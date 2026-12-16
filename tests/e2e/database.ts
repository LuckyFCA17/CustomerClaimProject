import { execFile } from "node:child_process";
import { promisify } from "node:util";

import mariadb from "mariadb";

/**
 * Basis data khusus E2E.
 *
 * Dipisah dari basis data pengembangan dengan sengaja. Pengujian ini memindahkan klaim
 * sampai `VERIFIED_CLOSED` dan menaikkan siklus CPAR — bila dijalankan atas data kerja,
 * ia merusak justru keadaan yang sedang dipakai orang untuk mencoba portal, dan
 * kerusakannya tidak kentara sampai seseorang mencari klaim yang statusnya berubah
 * sendiri.
 *
 * Nama basis datanya diturunkan dari DATABASE_URL yang berlaku, dengan akhiran `_e2e`,
 * supaya kredensial dan host-nya tidak perlu dikonfigurasi dua kali.
 */

const exec = promisify(execFile);

export function testDatabaseUrl(): string {
  const base = process.env.DATABASE_URL;

  if (!base) {
    throw new Error("DATABASE_URL belum diset — salin .env.example ke .env terlebih dahulu.");
  }

  const url = new URL(base);
  const name = url.pathname.replace(/^\//, "") || "ncc_portal";

  url.pathname = `/${name}_e2e`;

  return url.toString();
}

/**
 * Parameter koneksi tanpa memilih basis data, untuk membuat basis data uji bila belum ada.
 *
 * Tidak menunjuk basis data bawaan seperti versi Postgres-nya yang memakai `postgres`:
 * MySQL tidak punya basis data yang pasti ada dan pasti boleh diakses akun portal, dan
 * `mysql` maupun `information_schema` belum tentu terbuka bagi pengguna terbatas.
 */
function adminConfig(target: string) {
  const url = new URL(target);

  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    allowPublicKeyRetrieval: url.searchParams.get("allowPublicKeyRetrieval") === "true",
    ssl: url.searchParams.get("ssl") === "true" ? {} : undefined,
  };
}

/**
 * Menyiapkan basis data uji dari nol: dibuat bila belum ada, lalu seluruh tabelnya
 * dibuang, migrasi diterapkan, dan seed dijalankan.
 *
 * Tabelnya dibuang — bukan basis datanya — supaya koneksi yang menganggur tidak
 * menghalangi. `DROP DATABASE` gagal selama masih ada satu saja klien tersambung, dan
 * pada mesin pengembangan selalu ada.
 */
export async function resetTestDatabase(): Promise<string> {
  const url = testDatabaseUrl();
  const name = new URL(url).pathname.replace(/^\//, "");

  const admin = await mariadb.createConnection(adminConfig(url));

  try {
    // Nama basis data tidak bisa diparameterkan; ia sudah diturunkan dari DATABASE_URL
    // milik pemilik mesin ini, bukan dari masukan luar.
    await admin.query(
      `CREATE DATABASE IF NOT EXISTS \`${name.replaceAll("`", "``")}\`` +
        " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci",
    );
  } finally {
    await admin.end();
  }

  /*
   * Dikosongkan lewat skrip yang sama dengan yang dipakai orang, bukan lewat SQL sendiri.
   *
   * `--reset` di apply-migrations.mjs sudah tahu cara membuang tabel yang saling merujuk
   * (foreign key dimatikan sementara), dan memakainya di sini berarti jalur itu ikut teruji
   * setiap kali E2E dijalankan.
   */
  const env = { ...process.env, DATABASE_URL: url };

  // Migrasi diterapkan lewat skrip SQL yang sama dengan yang dipakai di Termux, bukan
  // lewat `prisma migrate deploy` — supaya yang diuji adalah jalur yang benar-benar
  // dipakai memasang portal.
  await exec("node", ["scripts/apply-migrations.mjs", "--reset"], { env, timeout: 120_000 });
  await exec("pnpm", ["exec", "tsx", "prisma/seed.ts"], { env, timeout: 180_000 });

  return url;
}

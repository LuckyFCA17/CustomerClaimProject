import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import "dotenv/config";

import { connectDb, dropAllTables, existingTables } from "./lib/db.mjs";

/**
 * Menerapkan migrasi Prisma tanpa schema-engine.
 *
 * `prisma migrate` menjalankan schema-engine, sebuah binary Rust yang hanya tersedia
 * untuk Linux glibc. Di Termux (Android, bionic libc) binary itu tidak dapat dijalankan,
 * sehingga basis data tidak bisa disiapkan dengan cara biasa.
 *
 * Satu hal berubah sejak pindah ke MySQL dan tidak dapat dipulihkan: **DDL MySQL tidak
 * transaksional.** `BEGIN` tidak membungkus `CREATE TABLE`; MySQL malah melakukan commit
 * implisit pada tiap pernyataan DDL. Jadi migrasi yang gagal di tengah meninggalkan basis
 * data separuh jalan, dan catatannya tidak ikut tertulis. Yang tersisa adalah pesan yang
 * menyebut persis itu, plus `--reset` untuk membangun ulang dari nol. Di Postgres dulu
 * kegagalan seperti itu dibatalkan sendiri oleh transaksinya.
 *
 * Skrip ini membaca berkas migration.sql yang sama persis, menjalankannya berurutan,
 * lalu mencatatnya di tabel _prisma_migrations dengan checksum yang sama seperti yang
 * ditulis Prisma. Dengan begitu basis data hasil Termux tetap dianggap mutakhir oleh
 * `prisma migrate status` di mesin biasa — bukan jalur bercabang yang nanti bentrok.
 *
 *   node scripts/apply-migrations.mjs [--dry-run] [--repair] [--reset]
 *
 * --dry-run  sebutkan apa yang akan diterapkan, tanpa mengubah apa pun
 * --repair   catatan migrasi ada tapi tabelnya tidak; ulangi dari awal (basis data harus kosong)
 * --reset    HAPUS seluruh tabel lalu bangun ulang dari nol
 */

const MIGRATIONS_DIR = path.resolve("prisma/migrations");
const dryRun = process.argv.includes("--dry-run");
const reset = process.argv.includes("--reset");
const repair = process.argv.includes("--repair");

/** Sebagian tabel inti; cukup untuk membuktikan migrasi benar-benar menyentuh basis data. */
const CORE_TABLES = ["User", "Role", "Claim", "Department"];

function checksumOf(sql) {
  return createHash("sha256").update(sql).digest("hex");
}

async function migrationFolders() {
  const entries = await readdir(MIGRATIONS_DIR, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort(); // nama folder diawali timestamp, jadi urutan abjad = urutan waktu
}

async function main() {
  const conn = await connectDb(process.env.DATABASE_URL, { multipleStatements: true });

  try {
    if (reset && !dryRun) {
      // Membuang seluruh tabel sekaligus menghapus _prisma_migrations, jadi catatan dan
      // isi basis data pasti kembali sejalan. Destruktif, dan hanya terjadi bila --reset
      // disebut secara eksplisit.
      const dropped = await dropAllTables(conn);
      console.log(`  ! --reset: ${dropped} tabel dihapus`);
    }

    /*
     * Bentuk tabelnya mengikuti yang dibuat Prisma di MySQL, bukan terjemahan dari versi
     * Postgres: `TIMESTAMPTZ` tidak ada di MySQL, dan `DATETIME(3)` yang dipakai Prisma
     * menyimpan milidetik seperti aslinya. Nama dan lebar kolomnya harus sama persis,
     * sebab `prisma migrate status` di mesin biasa membaca tabel yang sama.
     */
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`_prisma_migrations\` (
        \`id\`                  VARCHAR(36)  NOT NULL,
        \`checksum\`            VARCHAR(64)  NOT NULL,
        \`finished_at\`         DATETIME(3)  NULL,
        \`migration_name\`      VARCHAR(255) NOT NULL,
        \`logs\`                TEXT         NULL,
        \`rolled_back_at\`      DATETIME(3)  NULL,
        \`started_at\`          DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`applied_steps_count\` INTEGER UNSIGNED NOT NULL DEFAULT 0,
        PRIMARY KEY (\`id\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    `);

    if (repair && !reset && !dryRun) {
      // Mengosongkan catatan saja tidak cukup bila tabelnya masih separuh ada: migrasi
      // pertama akan berhenti di objek yang sudah eksis, dan basis data tertinggal lebih
      // kacau daripada sebelum perbaikan dimulai. Jadi diperiksa dulu, bukan sesudah.
      const leftovers = await existingTables(conn, CORE_TABLES);

      if (leftovers.length > 0) {
        throw new Error(
          `Basis data masih berisi tabel ${leftovers.join(", ")}, jadi migrasi tidak bisa\n` +
            `  diulang dari awal. --repair hanya untuk basis data yang sudah kosong.\n` +
            `  Untuk membangun ulang dari nol (SELURUH DATA HILANG): pnpm db:apply-sql --reset`,
        );
      }

      const result = await conn.query("DELETE FROM `_prisma_migrations`");
      console.log(
        `  · catatan migrasi dikosongkan (${result.affectedRows} baris) — seluruhnya akan diulang`,
      );
    }

    const rows = await conn.query(
      "SELECT `migration_name` AS name FROM `_prisma_migrations` WHERE `rolled_back_at` IS NULL",
    );
    const applied = new Set(rows.map((row) => row.name));

    const folders = await migrationFolders();
    let count = 0;

    for (const name of folders) {
      if (applied.has(name)) {
        console.log(`  · ${name} — sudah diterapkan`);
        continue;
      }

      const sql = await readFile(path.join(MIGRATIONS_DIR, name, "migration.sql"), "utf8");

      if (dryRun) {
        console.log(`  · ${name} — akan diterapkan (${sql.split(";").length - 1} statement)`);
        continue;
      }

      /*
       * Tanpa transaksi, dan itu bukan kelalaian.
       *
       * MySQL melakukan commit implisit pada setiap pernyataan DDL, sehingga `BEGIN` di
       * sini hanya akan memberi rasa aman yang palsu: `CREATE TABLE` yang sudah jalan tidak
       * akan ikut dibatalkan oleh `ROLLBACK`. Yang dapat dilakukan adalah menyebut keadaan
       * sebenarnya ketika gagal, supaya orang berikutnya tahu basis datanya separuh jalan.
       */
      try {
        await conn.query(sql);
        await conn.query(
          "INSERT INTO `_prisma_migrations`" +
            " (`id`, `checksum`, `migration_name`, `started_at`, `finished_at`, `applied_steps_count`)" +
            " VALUES (?, ?, ?, NOW(3), NOW(3), 1)",
          [randomUUID(), checksumOf(sql), name],
        );
      } catch (error) {
        throw new Error(
          `Migrasi ${name} gagal: ${error instanceof Error ? error.message : error}\n` +
            "  DDL MySQL tidak transaksional, jadi sebagian pernyataan mungkin sudah jalan\n" +
            "  sementara migrasinya TIDAK tercatat. Bangun ulang dari nol dengan:\n" +
            "    pnpm db:apply-sql --reset   (SELURUH DATA HILANG)",
        );
      }

      console.log(`  · ${name} — diterapkan`);
      count += 1;
    }

    if (dryRun) {
      console.log("Pemeriksaan selesai; tidak ada yang diubah.");
      return;
    }

    // Catatan di _prisma_migrations bisa bertahan meski tabelnya hilang — misalnya
    // setelah tabelnya dibuang manual. Tanpa pemeriksaan ini skrip akan melaporkan
    // "sudah diterapkan" untuk basis data yang sebenarnya kosong, dan kegagalannya
    // baru muncul jauh kemudian sebagai "tidak bisa login".
    const present = await existingTables(conn, CORE_TABLES);
    const missing = CORE_TABLES.filter((table) => !present.includes(table));

    if (missing.length > 0) {
      throw new Error(
        `Migrasi tercatat sudah diterapkan, tetapi tabel ${missing.join(", ")} tidak ada.\n` +
          `  Catatan migrasi tidak lagi mencerminkan isi basis data.\n` +
          `  Jalankan: pnpm db:apply-sql --repair`,
      );
    }

    console.log(`Selesai. ${count} migrasi baru diterapkan; tabel inti terverifikasi ada.`);
  } finally {
    await conn.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

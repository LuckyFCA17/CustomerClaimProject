import mariadb from "mariadb";

/**
 * Akses basis data untuk skrip perkakas (apply-migrations, doctor, run).
 *
 * Ketiganya dulu memakai driver `pg` langsung, masing-masing dengan query
 * `pg_tables`-nya sendiri. Setelah pindah ke MySQL, perbedaan dialeknya cukup banyak —
 * `information_schema` ganti bentuk, parameter `$1` jadi `?`, DDL tidak lagi transaksional
 * — sehingga menyalinnya tiga kali berarti tiga peluang salah yang berbeda-beda.
 */

/**
 * `multipleStatements` menyala karena satu berkas migrasi berisi banyak pernyataan dan
 * dijalankan sebagai satu `query()`.
 *
 * Memecahnya sendiri pada tanda titik koma akan salah pada titik koma di dalam string,
 * komentar, maupun badan trigger — dan salahnya baru terlihat pada migrasi yang sudah
 * separuh jalan.
 */
export async function connectDb(connectionString, { multipleStatements = false } = {}) {
  if (!connectionString) {
    throw new Error("DATABASE_URL belum diset. Salin .env.example ke .env terlebih dahulu.");
  }

  try {
    return await mariadb.createConnection({
      ...parseUrl(connectionString),
      multipleStatements,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    throw new Error(
      `Tidak dapat terhubung ke basis data: ${reason}\n${startupHint()}`,
    );
  }
}

/**
 * URL dipecah sendiri, tidak diserahkan ke driver.
 *
 * Satu alasannya konkret: MySQL 8 memakai `caching_sha2_password`, dan lewat koneksi tanpa
 * TLS klien harus mengambil kunci RSA server lebih dulu. Driver menolaknya secara bawaan
 * dengan `ER_CANNOT_RETRIEVE_RSA_KEY`, yang pesannya tidak menyebut obatnya sama sekali.
 * Jadi `allowPublicKeyRetrieval` pada query string diteruskan secara eksplisit di sini.
 */
function parseUrl(connectionString) {
  const url = new URL(connectionString);
  const params = url.searchParams;

  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    allowPublicKeyRetrieval: params.get("allowPublicKeyRetrieval") === "true",
    ssl: params.get("ssl") === "true" ? {} : undefined,
    connectTimeout: 5000,
  };
}

/** Saran menyalakan basis data, disamakan di ketiga skrip. */
export function startupHint() {
  return (
    "  Nyalakan MySQL lebih dulu:\n" +
    "    Termux : mariadbd-safe -u $(whoami) &\n" +
    "    Docker : pnpm db:up\n" +
    "    Linux  : sudo service mysql start"
  );
}

/** Tabel yang benar-benar ada pada basis data yang sedang dipakai. */
export async function existingTables(conn, names) {
  if (names.length === 0) return [];

  const placeholders = names.map(() => "?").join(", ");
  const rows = await conn.query(
    `SELECT table_name AS name FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name IN (${placeholders})`,
    names,
  );

  return rows.map((row) => row.name);
}

/**
 * Mengosongkan basis data: seluruh tabel dibuang, bukan schema-nya.
 *
 * MySQL tidak punya schema di dalam database seperti Postgres, sehingga `DROP SCHEMA
 * public CASCADE` tidak ada padanannya. Pemeriksaan foreign key dimatikan sementara karena
 * tabel-tabelnya saling merujuk dan tidak ada urutan penghapusan yang aman tanpa itu.
 */
export async function dropAllTables(conn) {
  const rows = await conn.query(
    `SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()`,
  );

  if (rows.length === 0) return 0;

  await conn.query("SET FOREIGN_KEY_CHECKS = 0");

  try {
    const quoted = rows.map((row) => `\`${row.name}\``).join(", ");
    await conn.query(`DROP TABLE IF EXISTS ${quoted}`);
  } finally {
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  }

  return rows.length;
}

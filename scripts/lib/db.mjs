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

    throw new Error(`Tidak dapat terhubung ke basis data: ${reason}\n${remedy(error)}`);
  }
}

/**
 * Perintah klien yang disarankan, selalu lewat TCP.
 *
 * `mariadb -u …` tanpa host memakai socket lokal, dan di Termux socket itu sering tidak
 * pernah dibuat: perintahnya berhenti dengan ERROR 2002 meski servernya jalan dan
 * melayani TCP. Saran yang mati di langkah pertama lebih buruk daripada tidak ada saran,
 * karena pembacanya menyangka sudah menjalankannya.
 */
const CLIENT = "mariadb --protocol=TCP -h 127.0.0.1 -P 3306 -u root";

/**
 * Langkah yang disarankan untuk seluruh kegagalan basis data yang dapat diperbaiki.
 *
 * `pnpm db:setup` didahulukan, bukan perintah SQL mentah, karena ia mengerjakan hal yang
 * sama **lalu membuktikannya**: ia menyambung ulang memakai DATABASE_URL yang sama persis
 * dengan yang dipakai portal. Menempel SQL dengan tangan sudah terbukti rapuh — socket
 * yang tidak ada membuat perintahnya berhenti sebelum menyentuh server, dan keluarannya
 * tidak menyerupai kegagalan.
 */
const SETUP =
  "  Jalankan:\n" +
  "    pnpm db:setup        # buat basis data dan akunnya, lalu buktikan portal bisa masuk\n" +
  "    pnpm db:apply-sql    # bangun tabel\n" +
  "    pnpm db:seed         # isi data awal";

/**
 * Saran yang cocok dengan kegagalannya, bukan satu saran untuk semua.
 *
 * Dulu setiap kegagalan koneksi dijawab "nyalakan MySQL lebih dulu". Pada kegagalan
 * autentikasi saran itu bukan sekadar tidak berguna melainkan menyesatkan: layarnya
 * menulis "✓ MySQL menerima koneksi" satu baris di atasnya, dan pembacanya diarahkan
 * menyalakan sesuatu yang sudah menyala.
 */
function remedy(error) {
  const code = error && typeof error === "object" ? error.errno : undefined;

  // 1045 ER_ACCESS_DENIED_ERROR
  if (code === 1045) {
    return (
      "  Server berjalan, tetapi akunnya ditolak. Penyebab tersering di Termux: akun\n" +
      "  anonim ''@'localhost' yang dibuat mariadb-install-db membajak 'ncc'@'%',\n" +
      "  karena host yang lebih spesifik menang dalam pencocokan akun MySQL.\n" +
      `${SETUP}\n` +
      "  Manual, bila penyiapannya tidak dapat dipakai:\n" +
      `    ${CLIENT} -e "CREATE USER IF NOT EXISTS 'ncc'@'localhost' IDENTIFIED BY 'ncc';"\n` +
      `    ${CLIENT} -e "GRANT ALL ON ncc_portal.* TO 'ncc'@'localhost'; FLUSH PRIVILEGES;"`
    );
  }

  /*
   * 1044 ER_DBACCESS_DENIED_ERROR — akunnya sah, tetapi tidak berhak atas basis data itu.
   *
   * Dibedakan dari 1049 dengan sengaja: dari sisi pemakai keduanya terasa sama ("basis
   * datanya kenapa?"), tetapi obatnya berbeda. 1049 berarti basis datanya tidak ada; 1044
   * berarti ada tetapi tertutup — atau tidak ada dan akun itu tak boleh melihatnya,
   * sehingga MySQL sengaja tidak membedakan keduanya bagi pemanggil yang tak berhak.
   */
  if (code === 1044) {
    return (
      "  Akunnya diterima, tetapi tidak berhak atas basis data itu — atau basis datanya\n" +
      "  memang belum ada.\n" +
      `${SETUP}`
    );
  }

  // 1049 ER_BAD_DB_ERROR
  if (code === 1049) {
    return `  Server berjalan dan akunnya diterima, tetapi basis datanya belum ada.\n${SETUP}`;
  }

  if (String(error && error.message).includes("RSA")) {
    return (
      "  MySQL 8 memakai caching_sha2_password dan butuh TLS lewat koneksi biasa.\n" +
      "  Tambahkan ?ssl=true pada DATABASE_URL, atau ?allowPublicKeyRetrieval=true\n" +
      "  di jaringan tepercaya seperti localhost."
    );
  }

  return startupHint();
}

/**
 * URL dipecah sendiri, tidak diserahkan ke driver.
 *
 * Satu alasannya konkret: MySQL 8 memakai `caching_sha2_password`, dan lewat koneksi tanpa
 * TLS klien harus mengambil kunci RSA server lebih dulu. Driver menolaknya secara bawaan
 * dengan `ER_CANNOT_RETRIEVE_RSA_KEY`, yang pesannya tidak menyebut obatnya sama sekali.
 * Jadi `allowPublicKeyRetrieval` pada query string diteruskan secara eksplisit di sini.
 */
export function parseUrl(connectionString) {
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

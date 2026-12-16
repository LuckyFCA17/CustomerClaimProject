import "dotenv/config";

import { connectDb } from "./lib/db.mjs";

/**
 * Memastikan basis data benar-benar terjangkau sebelum perintah panjang dimulai.
 *
 * Alasannya satu dan konkret: adapter Prisma menelan sebab kegagalan koneksi. Apa pun
 * yang salah — server mati, akun ditolak, basis data belum ada — keluar sebagai kalimat
 * yang sama:
 *
 *   pool failed to retrieve a connection from pool (pool connections: active=0 idle=0)
 *
 * Kalimat itu benar tetapi tidak dapat ditindaklanjuti, dan ia muncul di tengah jejak
 * tumpukan sepanjang tiga layar. Pemeriksaan di sini menyambung memakai driver langsung,
 * sehingga galat aslinya terbaca utuh dan `connectDb` dapat menyebutkan obatnya.
 *
 * Dijalankan sebelum seed, bukan menggantikannya: bila koneksinya sehat, skrip ini diam
 * dan seed berjalan seperti biasa.
 */
/*
 * Galatnya dicetak, bukan dilempar.
 *
 * Lemparan yang tidak tertangkap membuat Node mencetak baris sumber, pesan, lalu jejak
 * tumpukan — dan pesannya tenggelam di tengah. Itu kekurangan yang sama persis dengan
 * yang hendak diperbaiki pemeriksaan ini.
 */
try {
  const conn = await connectDb(process.env.DATABASE_URL);

  try {
    await conn.query("SELECT 1");
  } finally {
    await conn.end().catch(() => undefined);
  }
} catch (error) {
  console.error(`\n${error instanceof Error ? error.message : error}\n`);
  process.exit(1);
}

import { randomUUID } from "node:crypto";

import type { CounterScope } from "@/generated/prisma/enums";

/**
 * Klien Prisma minimum yang dibutuhkan generator nomor. Dipersempit agar fungsi ini
 * bisa dipanggil dengan klien transaksi (`tx`) maupun klien utama.
 */
export interface CounterClient {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
  $executeRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<number>;
}

interface CounterRow {
  value: number | bigint;
}

function twoDigitYear(date: Date): string {
  return String(date.getFullYear() % 100).padStart(2, "0");
}

function twoDigitMonth(date: Date): string {
  return String(date.getMonth() + 1).padStart(2, "0");
}

/**
 * Menaikkan pencacah satu langkah dan mengembalikan nilai barunya.
 *
 * MySQL tidak punya `RETURNING`, jadi idiomnya dua pernyataan:
 * `INSERT … ON DUPLICATE KEY UPDATE value = LAST_INSERT_ID(value + 1)` menaikkan nilainya
 * secara atomik sekaligus menitipkannya ke `LAST_INSERT_ID`, lalu `SELECT LAST_INSERT_ID()`
 * mengambilnya kembali.
 *
 * **Wajib dipanggil di dalam `$transaction`.** `LAST_INSERT_ID()` adalah nilai per
 * koneksi, bukan per pernyataan: di luar transaksi, kedua pernyataan itu dapat mendarat di
 * koneksi berbeda dari pool, dan yang terbaca adalah nomor milik permintaan orang lain —
 * atau nol. Transaksi interaktif Prisma mengunci satu koneksi, sehingga keduanya pasti
 * berpasangan. Ini juga yang membuat nomor tidak "terbakar" ketika transaksinya gagal.
 *
 * Pada Postgres dulu satu pernyataan `INSERT … ON CONFLICT … RETURNING` sudah cukup, dan
 * syarat transaksi hanya soal nomor yang terbakar. Di MySQL syarat itu menjadi soal benar
 * atau salahnya nomor, jadi pelanggarnya tidak lagi tak berakibat.
 */
async function nextValue(client: CounterClient, scope: CounterScope, bucket: string): Promise<number> {
  /*
   * Id dibuat di sini, bukan oleh basis data. `@default(cuid())` hanya berlaku pada
   * operasi Prisma, dan MySQL tidak punya padanan `gen_random_uuid()` yang dipakai versi
   * Postgres-nya. Nilainya hanya terpakai pada baris yang benar-benar baru.
   */
  const id = randomUUID();

  const affected = await client.$executeRaw`
    INSERT INTO \`Counter\` (\`id\`, \`scope\`, \`bucket\`, \`value\`, \`createdAt\`, \`updatedAt\`)
    VALUES (${id}, ${scope}, ${bucket}, 1, NOW(3), NOW(3))
    ON DUPLICATE KEY UPDATE \`value\` = LAST_INSERT_ID(\`value\` + 1), \`updatedAt\` = NOW(3)
  `;

  /*
   * Baris baru dibedakan dari jumlah baris terpengaruh, bukan dibaca dari
   * `LAST_INSERT_ID()`.
   *
   * MySQL melaporkan 1 untuk INSERT biasa dan 2 untuk ON DUPLICATE KEY UPDATE yang
   * benar-benar mengubah baris. Pembedaan itu diperlukan karena pada baris baru
   * `LAST_INSERT_ID()` **tidak** diisi pernyataan di atas — `Counter.id` bukan kolom
   * AUTO_INCREMENT, jadi yang terbaca adalah nilai yang tertinggal di koneksi itu, yaitu
   * nol pada koneksi segar atau nomor bucket lain pada koneksi yang sudah terpakai.
   * Membaca `LAST_INSERT_ID()` tanpa membedakan ini akan memberi nomor pertama tiap bucket
   * sebuah nilai yang salah, dan salahnya tidak selalu terlihat.
   */
  if (affected === 1) return 1;

  const rows = await client.$queryRaw<CounterRow[]>`SELECT LAST_INSERT_ID() AS \`value\``;

  const raw = rows[0]?.value;

  // Driver mariadb dapat mengembalikan BIGINT UNSIGNED sebagai BigInt.
  const value = typeof raw === "bigint" ? Number(raw) : raw;

  if (typeof value !== "number" || !Number.isFinite(value) || value < 1) {
    throw new Error(`Gagal menaikkan pencacah ${scope}/${bucket}.`);
  }

  return value;
}

/** Claim No: `NID/CC/{YY}/{MM}/{0001}` — pencacah direset tiap bulan. */
export async function nextClaimNo(client: CounterClient, now: Date = new Date()): Promise<string> {
  const yy = twoDigitYear(now);
  const mm = twoDigitMonth(now);
  const value = await nextValue(client, "CLAIM", `${yy}-${mm}`);

  return `NID/CC/${yy}/${mm}/${String(value).padStart(4, "0")}`;
}

/** CPAR No: `NID/CPAR/{YY}/{0001}` — pencacah direset tiap tahun. */
export async function nextCparNo(client: CounterClient, now: Date = new Date()): Promise<string> {
  const yy = twoDigitYear(now);
  const value = await nextValue(client, "CPAR", yy);

  return `NID/CPAR/${yy}/${String(value).padStart(4, "0")}`;
}

/** Format nomor untuk klaim yang masih DRAFT dan belum punya Claim No. */
export function draftLabel(claimId: string): string {
  return `DRAFT-${claimId.slice(-6).toUpperCase()}`;
}

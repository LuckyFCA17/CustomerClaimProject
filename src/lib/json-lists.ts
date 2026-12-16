import { z } from "zod";

/**
 * Daftar yang tersimpan sebagai kolom Json.
 *
 * MySQL tidak mendukung scalar list Prisma (`String[]`, `RoleCode[]`) sama sekali —
 * Postgres menyimpannya sebagai array asli, MySQL tidak punya padanannya. Enam kolom
 * portal ini karena itu pindah ke Json.
 *
 * Json dipilih, bukan tabel join, atas satu dasar yang dapat diperiksa: tidak ada satu
 * pun query yang menyaring isinya — tak ada `has`, `hasSome`, maupun `hasEvery` di
 * seluruh basis kode. Keenamnya ditulis utuh dan dibaca utuh. Tabel join akan menambah
 * enam tabel, enam migrasi, dan join pada tiap pembacaan untuk kemampuan yang tidak ada
 * pemakainya.
 *
 * Yang hilang dicatat jujur: basis data tidak lagi menjamin isinya. `RoleCode[]` dulu
 * ditolak Postgres bila nilainya di luar enum; sekarang yang menolak adalah pembaca di
 * bawah ini. Karena itu pembacaannya **wajib** lewat fungsi-fungsi ini, bukan lewat cast.
 *
 * Polanya sama dengan `CparSection.data`, yang sejak awal Json dan dibaca lewat
 * `readActionPlan` — jadi ini bukan mekanisme baru di portal ini, melainkan yang sudah
 * ada diperluas ke enam kolom lagi.
 */

/**
 * Nilai yang bukan daftar dibaca sebagai daftar kosong, bukan dilempar.
 *
 * Kolomnya memang bisa berisi apa saja dari sudut pandang basis data, dan satu baris
 * rusak tidak boleh menjatuhkan halaman yang menampilkan seratus baris lain. Yang
 * menjaga isinya tetap benar adalah skema Zod di jalur tulis.
 */
const stringList = z.array(z.string()).catch([]);

/** Daftar teks dari kolom Json — alamat email, path lampiran. */
export function readStringList(value: unknown): readonly string[] {
  return stringList.parse(value);
}

/**
 * Daftar nilai enum dari kolom Json, disaring terhadap nilai yang sah.
 *
 * Nilai asing dibuang satu per satu, bukan membuang seluruh daftarnya: satu role yang
 * dihapus dari enum tidak boleh membuat grup penerima kehilangan seluruh anggotanya dan
 * diam-diam berhenti mengirim email.
 */
export function readEnumList<T extends string>(
  value: unknown,
  allowed: Readonly<Record<string, T>> | readonly T[],
): readonly T[] {
  const valid = new Set<string>(Array.isArray(allowed) ? allowed : Object.values(allowed));

  return readStringList(value).filter((entry): entry is T => valid.has(entry));
}

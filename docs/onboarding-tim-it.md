# Onboarding tim IT — NCC Portal

Dokumen ini untuk orang yang akan **mengoperasikan dan memperbaiki** portal ini, bukan
yang membangunnya. Ditulis dengan satu asumsi: Anda terbiasa dengan CodeIgniter 3, PHP,
dan MySQL, dan belum pernah menyentuh Next.js, TypeScript, maupun Prisma.

Asumsi itu penting karena menentukan apa yang perlu dijelaskan. Yang sudah Anda kuasai —
MySQL, HTTP, form, sesi, hak akses — tidak diulang. Yang berbeda dijelaskan sebagai
**perbedaan dari CI3**, bukan dari nol.

## Yang tidak ada di sini

| Pertanyaan | Jawabannya di |
|---|---|
| Cara memasang dan menjalankan | [`README.md`](../README.md) §Setup |
| Cara memasang di server pabrik | [`docs/migrasi-server-internal.md`](./migrasi-server-internal.md) |
| Arti istilah domain (CPAR, Siklus, Kapasitas) | [`GLOSSARY.md`](../GLOSSARY.md) |
| Kenapa sebuah keputusan diambil | [`docs/adr/`](./adr/) |
| Aturan bisnis yang diasumsikan | [`ASSUMPTIONS.md`](../ASSUMPTIONS.md) |

Bacalah `GLOSSARY.md` lebih dulu — 22 istilah, sepuluh menit. Tanpa itu, nama berkas dan
nama fungsi di portal ini tidak akan berarti apa-apa.

## 1. Peta dari CodeIgniter 3

| Di CI3 | Di portal ini | Catatan |
|---|---|---|
| `controllers/Claim.php::detail()` | `src/app/(portal)/claims/[id]/page.tsx` | Berkasnya **adalah** URL-nya. Tidak ada tabel routing |
| `models/Claim_model.php` | `prisma/schema.prisma` + query di tempat pakai | Tidak ada kelas model; query ditulis di halaman atau di `src/server/` |
| `views/claim/detail.php` | `page.tsx` + komponen di `src/components/` | Keduanya satu berkas yang sama — tidak ada pemisahan controller/view |
| `config/routes.php` | struktur folder `src/app/` | `claims/[id]/edit/page.tsx` → `/claims/abc/edit` |
| `$this->form_validation->set_rules()` | skema Zod di `src/schemas/` | Skema yang sama dipakai peramban **dan** server |
| endpoint AJAX | **server action** di `src/server/actions/` | Lihat di bawah — ini perbedaan terbesar |
| `$this->db->query("SELECT …")` | `db.claim.findMany({ where: … })` | SQL tetap bisa, tapi hampir tidak pernah perlu |
| `$this->session->userdata('role')` | `can(user, action, claim)` | Satu sumber kebenaran, lihat §3 |
| `$this->load->library('email')` | `src/server/claim-notifications.ts` | Template React di `src/emails/` |

### Server action: yang paling perlu dipahami

Di CI3, tombol "Simpan" mengirim POST ke sebuah controller, yang membaca `$_POST`,
memvalidasi, menulis ke basis data, lalu redirect atau mengembalikan JSON.

Di sini tidak ada lapisan itu. Fungsi server dipanggil **langsung** dari komponen:

```tsx
// komponen (berjalan di peramban)
<button onClick={() => cancelCpar(cparId, { reason })}>Batalkan</button>
```

```ts
// src/server/actions/cpar.ts — berjalan di server, tidak pernah dikirim ke peramban
"use server";

export async function cancelCpar(cparId: string, input: unknown): Promise<ActionResult> {
  const actor = await requireActor();      // siapa yang memanggil
  assertCan(actor, "cpar.cancel", context); // boleh atau tidak
  const parsed = cancelCparSchema.safeParse(input); // isian sah atau tidak
  // … tulis ke basis data
}
```

Next.js yang mengurus HTTP di antaranya. Tiga akibat yang perlu diingat:

1. **`"use server"` di baris pertama berarti berkas itu tidak pernah sampai ke peramban.**
   Kunci, kata sandi, dan query boleh ada di sana.
2. **Argumennya datang dari luar dan tidak dapat dipercaya**, persis seperti `$_POST`.
   Itu sebabnya tiap aksi memanggil `requireActor`, `assertCan`, lalu Zod — berurutan,
   tanpa kecuali.
3. **Tidak ada URL yang bisa di-`curl`.** Menguji satu aksi berarti memanggil fungsinya,
   bukan menembak endpoint.

## 2. Mau mengubah X, sentuh berkas Y

| Yang ingin diubah | Berkasnya |
|---|---|
| Bentuk tabel, kolom baru | `prisma/schema.prisma`, lalu migrasi |
| Siapa boleh melakukan apa | `src/lib/permissions.ts` — **satu-satunya** tempat |
| Aturan isian form | `src/schemas/` |
| Apa yang terjadi saat tombol ditekan | `src/server/actions/` |
| Tampilan satu halaman | `src/app/(portal)/…/page.tsx` |
| Potongan tampilan yang dipakai ulang | `src/components/` |
| Isi dan penerima email | `src/server/claim-notifications.ts`, template di `src/emails/` |
| Tata letak lembar cetak | `src/app/print/…/page.tsx` |
| Label status di layar | `src/config/claim-status.ts` — **baca ADR 0006 dulu** |
| Perhitungan status klaim | `src/server/claim-status.ts` — **baca ADR 0001 dulu** |

Ukurannya, supaya terbayang: ~50.900 baris tulisan tangan, 28 model basis data, 28 aksi
izin, 43 server action, 25 halaman, 40 berkas uji.

## 3. Tiga aturan yang tidak boleh dilanggar

Ketiganya bukan gaya penulisan. Melanggarnya menghasilkan bug yang tidak terlihat sampai
auditor atau pelanggan yang menemukannya.

### a. Hak akses diperiksa di server, tiga lapis

```
middleware (src/middleware.ts)     → penjaga kasar per awalan URL
can() / assertCan()                → penjaga sebenarnya, di dalam server action
tombol disembunyikan di UI         → kenyamanan, BUKAN pengaman
```

Menyembunyikan tombol tidak menghalangi siapa pun. Tiap server action **wajib** memanggil
`assertCan` sebelum menulis apa pun. `src/lib/permissions.ts` satu-satunya tempat aturan
itu ditulis — bila Anda menulis `if (user.role === "QA")` di tempat lain, aturannya sudah
pecah dua dan yang satu akan tertinggal.

### b. Klaim tidak pernah dihapus

Tidak ada `DELETE`. Pembatalan adalah **status**, bukan penghapusan baris. Ekstensi di
`src/lib/db.ts` menolak `delete` dan `deleteMany` pada 22 model, dan menyaring baris
ber-`deletedAt` dari seluruh pembacaan — termasuk relasi bertingkat.

Satu batas yang harus Anda tahu: relasi **to-one** tidak ikut tersaring, karena Prisma
tidak menerima `where` di sana. Lihat ADR 0002; itu pernah merusak login seharian.

### c. Status tidak boleh dilompati

Perpindahan status diperiksa `assertTransition`, bukan oleh tombol yang disembunyikan.
Status klaim sendiri **tidak disetel siapa pun** — ia dihitung dari seluruh CPAR-nya di
`src/server/claim-status.ts`, dengan satu aturan: klaim berada pada tahap CPAR yang paling
tertinggal.

Kalau Anda menulis `claim.status = "VERIFIED_CLOSED"` di mana pun, itu salah.

## 4. Satu putaran kerja yang aman

Empat perintah, berurutan. Yang pertama paling murah dan menangkap paling banyak.

```bash
pnpm typecheck     # gerbang termurah; jalankan ini lebih dulu, selalu
pnpm test          # 724 uji unit
pnpm lint          # ESLint
pnpm boot          # build bila perlu, lalu jalankan
```

Urutannya bukan selera. `tsc --noEmit` memakai **456 MB** dan selesai dalam **3 detik**,
sementara `next build` memakai 1.649 MB dan 72 detik — keduanya terukur, tabelnya ada di
[`README.md`](../README.md) bagian *Unggah foto gagal*. Angka itu diukur di ponsel Termux;
di server biasanya lebih cepat, tetapi perbandingannya tetap: gerbang termurah dijalankan
lebih dulu, karena ongkos yang penting adalah ongkos **gagal**, bukan ongkos berhasil.

`pnpm typecheck` yang paling sering menolong. TypeScript menolak kode yang tidak konsisten
sebelum dijalankan — kolom yang salah nama, argumen yang kurang, status yang tidak ada di
enum. Di PHP kesalahan seperti itu baru muncul saat halamannya dibuka.

Contoh nyata dari riwayat portal ini: kolom `cparKey` sengaja dibuat **wajib tanpa nilai
bawaan**, supaya `pnpm typecheck` menemukan ketiga tempat yang lupa mengisinya. Itu pola
yang dipakai berulang di sini — membuat kompiler yang mengingat, bukan orangnya.

### Kalau menyentuh basis data

```bash
pnpm db:setup        # buat basis data + akun; aman diulang
pnpm db:apply-sql    # terapkan migrasi
pnpm db:seed         # isi data contoh
pnpm checkup         # periksa semuanya sebelum menjalankan
```

`pnpm checkup` adalah perintah pertama yang harus dijalankan ketika ada yang aneh. Ia
memeriksa folder, `.env`, koneksi basis data, migrasi, seed, dan SMTP, lalu **menyebutkan
perintah perbaikannya**.

## 5. Membaca kegagalan

| Gejala | Lihat dulu |
|---|---|
| Tidak bisa login | `pnpm checkup` |
| "Access denied for user" | `pnpm db:setup` — sarannya menyebut sebabnya |
| Halaman galat 500 | log server; dalam mode produksi pesannya ada di sana, bukan di layar |
| PDF tidak terbit | `pnpm pdf:check --claim <id>` — butuh Chromium |
| Email tidak sampai | `pnpm mail:test --dry`, lalu periksa sertifikat SMTP |
| Uji gagal setelah perubahan Anda | baca nama ujinya; uji di portal ini diberi nama kalimat, bukan kode |

Pesan galat di portal ini sengaja menyebut obatnya, bukan hanya sebabnya. Kalau Anda
menemukan pesan yang tidak menyebut langkah berikutnya, itu kekurangan yang layak
diperbaiki — bukan hal yang harus Anda hafalkan.

## 6. Lima latihan, berurutan

Dikerjakan berurutan; tiap latihan memakai yang sebelumnya. Target seluruhnya satu minggu
sambil tetap mengerjakan pekerjaan lain.

**Latihan 1 — ubah satu kalimat.** Ganti teks bantuan (`hint`) salah satu status di
`src/config/claim-status.ts`. Jalankan `pnpm typecheck && pnpm test`, lalu `pnpm boot` dan
lihat perubahannya. Tujuannya mengenal putaran kerjanya, bukan perubahannya.

**Latihan 2 — tambah kolom.** Tambahkan satu kolom opsional pada satu model di
`prisma/schema.prisma`, buat migrasinya, tampilkan di halaman klaim. Anda akan menemui
Prisma, migrasi, dan komponen sekaligus. Perhatikan apa yang dikatakan `pnpm typecheck`
sebelum Anda sempat menjalankan apa pun.

**Latihan 3 — baca satu aturan izin.** Jawab dari kode, tanpa menjalankan portal: *siapa
yang boleh membatalkan CPAR yang sedang diisi, dan kenapa bukan QA staff?* Jawabannya ada
di `src/lib/permissions.ts` dan ADR 0005. Ini latihan membaca, bukan menulis.

**Latihan 4 — perbaiki satu bug buatan.** Minta rekan mengubah satu angka atau satu
pembanding di `src/lib/` tanpa memberi tahu di mana. Temukan lewat `pnpm test` yang gagal.
Tujuannya membuktikan bahwa uji di sini memang menangkap kesalahan, sehingga Anda percaya
padanya nanti.

**Latihan 5 — tambah satu aksi kecil.** Satu tombol, satu server action, satu entri di
matriks izin, satu uji. Inilah bentuk pekerjaan sehari-hari di portal ini. Tirulah
`cancelCpar` di `src/server/actions/cpar.ts` — ia memakai semua lapisan sekaligus dan
berkomentar padat.

## 7. Baca ADR sebelum menyentuh bagian ini

ADR adalah catatan keputusan yang **sulit dibalik**. Isinya bukan cara kerja, melainkan
alasan — termasuk pilihan yang ditolak dan sebabnya. Membaca yang relevan lebih murah
daripada mengulang perdebatan yang sudah selesai.

| Mau menyentuh | Baca |
|---|---|
| Perhitungan status atau pemeriksaan izin per CPAR | [ADR 0001](./adr/0001-gate-status-dari-tahap-cpar.md) |
| Apa pun yang membaca relasi bertingkat | [ADR 0002](./adr/0002-penyaringan-include-bertingkat.md) |
| Pembatalan CPAR, soft delete | [ADR 0003](./adr/0003-cpar-dibatalkan-tetap-terlihat.md) |
| Basis data, migrasi, kolom Json | [ADR 0004](./adr/0004-mysql-sebagai-basis-data.md) |
| Wewenang pembatalan, status yang mundur | [ADR 0005](./adr/0005-wewenang-pembatalan-cpar-bertingkat.md) |
| Label status, lembar cetak, ekspor | [ADR 0006](./adr/0006-label-status-indonesia-di-layar-inggris-di-lembar.md) |

Menulis ADR baru ketika keputusan Anda memenuhi ketiganya: sulit dibalik, mengherankan
tanpa konteks, dan hasil pertukaran nyata. Kalau tidak ketiganya, komentar di kode sudah
cukup.

## 8. Yang jujur perlu diketahui

**Node dan TypeScript baru bagi tim ini.** Ramp-up-nya nyata, dan latihan di §6 ada
justru karena itu. Yang menolong: TypeScript strict dan 724 uji membuat kesalahan muncul
saat mengetik, bukan saat pelanggan menelepon — dan itu justru lebih berharga bagi tim
yang belum hafal basis kodenya.

**Pengembangan memakai MariaDB bila di Termux, produksi memakai MySQL 8.4.** Perbedaannya
ditanggung driver, kecuali satu: autentikasi `caching_sha2_password` hanya ada di MySQL,
jadi ia tidak pernah teruji di laptop. Lihat ADR 0004.

**Cetak PDF jalan di Android, tetapi Chromium-nya dipasang sendiri.** Paketnya ada di repo
x11 Termux, dan binernya bernama `chromium-browser` — itu sebabnya `command -v chromium`
tidak menemukan apa pun walau paketnya terpasang penuh. `pnpm pdf:check` adalah
pembuktiannya, di ponsel maupun di server.

**Satu orang menulis sebagian besar portal ini bersama asisten AI.** Komentar di kode
karena itu lebih padat daripada lazimnya — banyak di antaranya menjelaskan *kenapa*, bukan
*apa*. Itu disengaja, dan dimaksudkan untuk Anda. Kalau ada komentar yang ternyata keliru
atau usang, memperbaikinya adalah kontribusi yang nyata.

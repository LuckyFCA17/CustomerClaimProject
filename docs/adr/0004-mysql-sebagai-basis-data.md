# MySQL 8.4 menggantikan PostgreSQL, dan enam daftar pindah ke kolom Json

Pengembangan memakai PostgreSQL, sedangkan tim IT yang akan mengoperasikan portal ini
memakai MySQL 8.4.3. Satu skema Prisma hanya punya satu `provider`, jadi mendukung
keduanya bukan pilihan yang tersedia. Yang dipilih: pindah seluruhnya ke MySQL, supaya
pengembangan dan produksi tidak pernah berbeda dialek.

## Considered Options

**Biarkan pengembangan di Postgres, produksi di MySQL.** Ditolak karena mustahil secara
teknis, bukan karena tidak disukai: `provider` di `datasource` tunggal, dan migrasi Prisma
berisi SQL khusus provider. Dua provider berarti dua skema yang harus dijaga sejalan
dengan tangan — dan perbedaan pertama yang lolos akan muncul sebagai bug produksi yang
tidak dapat direproduksi di laptop.

**Minta tim IT memasang PostgreSQL.** Ditolak. Keputusan "modifikasi, jangan bangun ulang"
bertumpu pada satu hal: tim IT harus sanggup mengoperasikan dan memperbaiki portal ini.
Menambah satu basis data yang tidak mereka kenal melawan dasar keputusan itu. Node sudah
cukup baru bagi mereka.

**Tabel join untuk enam daftar skalar.** Ditolak. MySQL tidak mendukung scalar list Prisma
(`String[]`, `RoleCode[]`) sama sekali, jadi keenamnya memang harus pindah — tetapi tidak
ada satu pun query yang menyaring isinya; tak ada `has`, `hasSome`, maupun `hasEvery` di
seluruh basis kode. Enam tabel, enam migrasi, dan join pada tiap pembacaan akan membayar
kemampuan yang tidak ada pemakainya. Polanya pun sudah ada: `CparSection.data` sejak awal
Json, dibaca lewat `readActionPlan`.

**Terjemahkan ketujuh belas migrasi satu per satu.** Ditolak. Tidak ada basis data MySQL
yang akan pernah memutar ulang riwayat Postgres itu, jadi hasilnya tujuh belas berkas yang
tak satu pun dijalankan, sambil menanggung tujuh belas peluang salah terjemah. Disatukan
jadi satu baseline; riwayatnya tetap ada di git.

## Consequences

**Basis data tidak lagi menjamin isi keenam daftar.** `RoleCode[]` dulu ditolak Postgres
bila nilainya di luar enum; sekarang yang menolak adalah `readEnumList` di
`lib/json-lists.ts`. Karena itu pembacaannya wajib lewat fungsi itu, bukan lewat cast, dan
nilai asing dibuang satu per satu — satu role yang dihapus dari enum tidak boleh membuat
grup penerima kehilangan seluruh anggotanya lalu diam-diam berhenti mengirim email.

**Nomor klaim sekarang bergantung pada transaksi untuk benar, bukan hanya untuk rapi.**
MySQL tidak punya `RETURNING`, jadi pencacah memakai
`ON DUPLICATE KEY UPDATE value = LAST_INSERT_ID(value + 1)` lalu `SELECT LAST_INSERT_ID()`.
Nilai itu hidup **per koneksi**: dipanggil di luar transaksi, dua permintaan bersamaan
dapat berbagi satu koneksi dari pool dan memperoleh nomor yang sama. Di Postgres satu
pernyataan `RETURNING` sudah cukup, sehingga melanggar syarat transaksi tidak berakibat
apa-apa; sekarang berakibat nomor klaim kembar. `seed.ts` yang dulu memanggilnya langsung
ikut dibungkus transaksi.

Dan satu jebakan yang terbukti nyata saat diuji: pada baris yang **baru dibuat**,
`LAST_INSERT_ID()` tidak diisi sama sekali — `Counter.id` bukan kolom AUTO_INCREMENT,
sehingga yang terbaca nol pada koneksi segar. Dibuktikan langsung di MySQL 8.0.46:
`ROW_COUNT()` melaporkan 1 untuk INSERT dan 2 untuk pembaruan, dan pembedaan itulah yang
dipakai. Tanpanya, nomor pertama tiap bulan akan menjadi `NID/CC/26/12/0000`.

**DDL MySQL tidak transaksional.** `scripts/apply-migrations.mjs` dulu membungkus tiap
migrasi dalam satu transaksi, sehingga kegagalan di tengah dibatalkan sendiri. MySQL
melakukan commit implisit pada setiap pernyataan DDL, jadi jaminan itu hilang dan tidak
dapat dipulihkan. Yang menggantikannya hanya pesan yang menyebut keadaan sebenarnya, plus
`--reset` untuk membangun ulang dari nol.

**`NULLS NOT DISTINCT` tidak punya padanan.** `GeneratedDocument` memperoleh kolom
`cparKey`, yaitu `cparId` yang tidak pernah NULL, dipelihara aplikasi lewat
`documentCparKey()`. Bukan generated column: Prisma tidak dapat memodelkannya, sehingga
`prisma migrate diff` akan mengusulkan menghapusnya pada setiap migrasi berikutnya —
jebakan pemeliharaan bagi tim yang menerima portal ini. Kolomnya wajib dan tanpa default,
supaya kompiler menemukan titik tulis yang lupa mengisinya.

**Kolom teks panjang harus disebut eksplisit.** Prisma memetakan `String` ke
`VARCHAR(191)` di MySQL, dan `STRICT_TRANS_TABLES` membuat tulisan yang melebihi itu
**galat**, bukan terpotong. Dua puluh delapan kolom dianotasi `@db.Text` atau
`@db.VarChar(n)`, panjangnya diambil dari skema Zod yang menjaganya. Satu di antaranya
memaksa perubahan perilaku: MySQL melarang DEFAULT pada kolom TEXT, sehingga
`Claim.qualityProblem` kehilangan `@default("")` dan nilai kosong untuk draft kini ditulis
eksplisit oleh pemanggilnya.

**`mode: "insensitive"` hilang, pencarian tetap sama.** Argumen itu hanya ada pada provider
Postgres; collation `utf8mb4_unicode_ci` sudah mengabaikan besar-kecil huruf. Yang perlu
dicatat: `mode` yang tertinggal **tidak** tertangkap kompiler — pemeriksaan properti
berlebih hanya berlaku pada object literal yang ditulis langsung di tempatnya, bukan pada
variabel `contains` yang dipakai bersama sembilan field di `claim-filters.ts`. Karena itu
ada uji yang menjaga ketiadaannya.

**Autentikasi menjadi masalah pemasangan.** MySQL 8 memakai `caching_sha2_password`, dan
`mysql_native_password` sudah dicabut dari 8.4. Lewat koneksi tanpa TLS, klien harus
mengambil kunci RSA server lebih dulu; tanpa itu koneksi gagal dengan
`ER_CANNOT_RETRIEVE_RSA_KEY`, yang pesannya tidak menyinggung TLS sama sekali. `doctor.mjs`
menerjemahkannya menjadi saran yang dapat ditindaklanjuti.

**Pengembangan di Termux memakai MariaDB, bukan MySQL.** Hanya MariaDB yang tersedia
sebagai paket Termux. Keduanya berbicara protokol yang sama dan driver `mariadb` melayani
keduanya, tetapi akibatnya `caching_sha2_password` tidak pernah teruji di laptop
pengembang — MariaDB tidak memakainya. Itu satu-satunya perbedaan yang baru muncul di
produksi, dan karena itu disebut di README.

## Apa yang benar-benar dibuktikan

Migrasi ini dijalankan terhadap MySQL **8.0.46** yang hidup, bukan hanya dikompilasi:
baseline diterapkan, seed berjalan penuh dan menghasilkan `NID/CC/26/12/0001`, dan enam
pemeriksaan lewat Prisma lolos — TEXT 4000 karakter bolak-balik utuh, Json bolak-balik,
Bad News versi 1 kedua ditolak, serta penyaring soft delete bertingkat beserta jalan
keluar `deletedAt: undefined` berfungsi.

Yang **tidak** dibuktikan di sini, dan harus diperiksa tim IT pada server sungguhan:
autentikasi `caching_sha2_password` dengan TLS, dan perilaku MySQL 8.4 yang berbeda dari
8.0 — terutama pencabutan `mysql_native_password`.

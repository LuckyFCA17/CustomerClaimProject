# Ekstensi soft delete menyaring include bertingkat lewat peta relasi yang dibangkitkan

Ekstensi query Prisma hanya memotong operasi tingkat atas; relasi yang dimuat lewat
`include`/`select` diselesaikan di dalam operasi induknya dan tidak pernah melewati
ekstensi. Dibuktikan: `claim.findUnique` dengan `include: { cpars }` memanggil callback
**satu kali**, untuk model `Claim` saja. Karena itu ekstensi menelusuri `include` dan
`select` secara rekursif dan menyuntikkan `deletedAt: null` pada tiap relasi yang
modelnya terdaftar soft delete, memakai peta relasi→model yang dibangkitkan dari
`prisma/schema.prisma` berbarengan dengan `prisma generate`.

Penelusurnya juga menyaring **sisi `where`**, bukan hanya `include`/`select`. Alasannya
bukan kerapian: `visibleClaimsWhere` memakai `cpars: { some: { responsibleDeptId } }`
untuk menentukan siapa boleh melihat klaim, jadi begitu pembatalan CPAR terkirim, CPAR
yang sudah dibatalkan tetap memberi akses kepada departemennya — kebocoran izin, bukan
sekadar baris yang seharusnya tersembunyi. Yang disuntik: `some`, `none`, `is`, `isNot`,
ditambah rekursi lewat `AND`/`OR`/`NOT` dan `_count.select`.

`every` sengaja **tidak** disuntik. `every: { X, deletedAt: null }` berarti "setiap baris
memenuhi X **dan** masih hidup", sehingga satu baris terhapus membuat seluruh syarat
gagal — kebalikan dari maksudnya, yaitu mengabaikan baris terhapus. Memperbaikinya butuh
`every` yang dibungkus ulang dengan `is` bertingkat, dan tidak ada pemanggil `every` di
basis kode ini. Jadi ia dibiarkan apa adanya, didokumentasikan, bukan ditebak.

Satu batas yang baru terlihat ketika portalnya benar-benar dijalankan: **relasi to-one
tidak dapat disaring di sini sama sekali.** Prisma hanya menerima `select` pada include
relasi to-one, dan mengirim `where` ke sana membuat seluruh query gagal dengan
"Unknown argument `where`" — bukan relasinya yang kosong, melainkan query-nya tidak jalan.
Itu merusak login portal, karena `user.findUnique` memuat `department` dan `roles.role`.

Akibatnya baris to-one yang sudah dihapus lunak tetap terbaca lewat include, dan itu
memang tidak dapat ditutup di lapisan ini: menyembunyikannya menuntut syarat pada induknya,
yang akan menghilangkan baris induk itu sendiri. Pemanggil yang peduli memeriksa
`deletedAt` relasinya sendiri. Sisi `where` tidak terkena batas ini — di sana `is`/`isNot`
memang sah untuk relasi to-one, karena yang disaring adalah baris induk, bukan relasinya.

Karena itu peta relasi yang dibangkitkan mencatat bentuknya, bukan hanya model tujuannya.

## Considered Options

**`Prisma.dmmf` untuk peta relasinya.** Tidak tersedia: generator `prisma-client` di
Prisma 7 tidak lagi mengekspor metadata skema ke runtime.

**Perbaiki 35 include dengan tangan.** Ditolak: benar hari ini, diam-diam salah pada
include berikutnya. Ini pengulangan kekeliruan yang sudah pernah terjadi di berkas ini —
`groupBy` yang lupa didaftarkan membuat gerbang evidence menghitung lampiran terhapus,
dan yang diperbaiki waktu itu adalah daftarnya, bukan tiap pemanggilnya.

**Uji penjaga statis.** Ditolak: ia melaporkan, tidak mengerjakan. Tiap include baru tetap
menuntut filter yang ditulis tangan, dan penguraian TypeScript lewat regex rapuh pada
`select` bersarang.

## Consequences

Kelas bug berpindah dari 35 titik yang tidak diuji ke satu penelusur yang diuji. Celah
pada penelusur berlaku di seluruh aplikasi sekaligus, jadi ia butuh ujinya sendiri.

Dan satu kali celah itu memang terjadi, dengan cara yang pantas dicatat: peta relasi versi
pertama hanya memetakan nama relasi ke nama model, tanpa membedakan daftar dari to-one.
Uji murninya memakai peta buatan tangan yang menyalin bentuk itu, sehingga **tidak ada satu
pun uji yang bisa gagal** — dua di antaranya bahkan menegaskan perilaku yang salah
(`include.reviewedBy.where`). Typecheck lolos, 679 uji lolos, lint bersih, dan login portal
tidak bisa dipakai sama sekali.

Yang menemukannya bukan uji, melainkan menjalankan portalnya: build produksi, masuk dengan
akun demo, dan membaca log server. Pelajarannya bukan "tambah uji" melainkan bahwa uji yang
memakai tiruan sederhana dari sebuah antarmuka hanya menguji tiruan itu — batas sebenarnya
ada di Prisma, dan tiruannya tidak memilikinya.

Penyaring tingkat atas tetap dipaksakan, tetapi yang bertingkat **menghormati
`deletedAt` yang ditulis pemanggil**. Bedanya disengaja: tidak ada jalur membaca baris
terhapus pada model yang sedang ditanyakan langsung, sementara satu tempat memang perlu
menampilkan relasi yang dibatalkan — kartu CPAR pada halaman klaim (ADR 0003). Jalan
keluarnya `deletedAt: undefined` pada where relasinya: bertipe sah, dan terbaca sebagai
pernyataan, bukan kelalaian.

Konsekuensi yang belum tertutup: `every` tetap bisa salah kalau nanti ada yang memakainya
pada relasi soft delete. Tidak ada yang menahan itu selain ADR ini.

Hari ini lubangnya laten: hanya `attachment` dan `claim` yang benar-benar di-soft-delete,
dan keduanya tidak pernah dibaca lewat include bertingkat. Yang mengaktifkannya adalah
pembatalan CPAR (lihat ADR 0003).

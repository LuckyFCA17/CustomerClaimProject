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

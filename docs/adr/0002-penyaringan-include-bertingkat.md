# Ekstensi soft delete menyaring include bertingkat lewat peta relasi yang dibangkitkan

Ekstensi query Prisma hanya memotong operasi tingkat atas; relasi yang dimuat lewat
`include`/`select` diselesaikan di dalam operasi induknya dan tidak pernah melewati
ekstensi. Dibuktikan: `claim.findUnique` dengan `include: { cpars }` memanggil callback
**satu kali**, untuk model `Claim` saja. Karena itu ekstensi menelusuri `include` dan
`select` secara rekursif dan menyuntikkan `deletedAt: null` pada tiap relasi yang
modelnya terdaftar soft delete, memakai peta relasi→model yang dibangkitkan dari
`prisma/schema.prisma` berbarengan dengan `prisma generate`.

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

Hari ini lubangnya laten: hanya `attachment` dan `claim` yang benar-benar di-soft-delete,
dan keduanya tidak pernah dibaca lewat include bertingkat. Yang mengaktifkannya adalah
pembatalan CPAR (lihat ADR 0003).

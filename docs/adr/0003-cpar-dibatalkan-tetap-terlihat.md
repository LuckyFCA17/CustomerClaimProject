# CPAR yang dibatalkan tetap terlihat, meski di-soft-delete

Nomor CPAR tidak pernah dipakai ulang — pencacahnya naik lewat `INSERT … ON CONFLICT DO
UPDATE`. Membatalkan `NID/CPAR/26/0003` karena itu meninggalkan lubang permanen pada
urutan nomor, dan soft delete biasa membuatnya hilang dari semua layar tanpa penjelasan.
Karena itu `Cpar` memperoleh `cancelledAt`, `cancelledById`, dan `cancelReason` untuk
maknanya, sementara `deletedAt` tetap diset supaya perhitungan status, pengingat, dan
dokumen mengabaikannya; satu-satunya tempat yang sengaja menampilkannya adalah kartu CPAR
di halaman klaim.

## Considered Options

**`cancelledAt` saja, tanpa `deletedAt`.** Ditolak: barisnya terbaca normal di mana-mana
dan setiap pembaca wajib mengecualikannya sendiri — persis kelas bug yang didokumentasikan
di `lib/db.ts`.

**Helper `$queryRaw` untuk kartu CPAR.** Ditolak setelah terbukti include bertingkat tidak
melewati ekstensi (ADR 0002): kartu itu sudah akan menampilkannya tanpa helper apa pun.
Yang dibutuhkan justru kebalikannya — filter eksplisit pada sebelas include `cpars` yang
harus mengecualikannya.

## Consequences

Kartu CPAR adalah satu-satunya include `cpars` yang sengaja tidak menyaring `deletedAt`.
Setelah ADR 0002, itu melawan arus bawaan dan karena itu harus ditulis sebagai
pengecualian berkomentar — bukan sebagai kelalaian yang kebetulan bekerja.

Pembatalan tidak cukup satu baris `update`: `MonitoringPeriod`, `MonitoringCheckItem`,
`ImprovementReport`, dan `GeneratedDocument` menyimpan `claimId` sendiri dan terbaca
langsung dari klaim, jadi keempatnya ikut ditandai dalam transaksi yang sama.

## Yang bertambah saat diimplementasikan

Menelusuri seluruh keturunan `Cpar` lewat foreign key memunculkan dua hal yang tidak
terlihat dari daftar empat anak di atas.

**`MonitoringResult` juga membawa `claimId`.** Ia menggantung pada `periodId`, bukan
`cparId`, sehingga tidak muncul saat yang dicari adalah anak langsung CPAR — tetapi ia
soft delete, membawa `claimId`, dan `@@index([claimId, recordedOn])` menunjukkan ia
memang dibaca dari klaim. Alasan yang sama berlaku padanya, jadi cascade-nya lima, bukan
empat.

**`Attachment` juga membawa `claimId`.** `claim-package.ts` mengambilnya dengan
`where: { claimId }`, jadi tanpa cascade, foto evidence CPAR yang dibatalkan tetap masuk
arsip ZIP klaim — bagian yang paling terlihat justru yang tertinggal. Tautannya
polimorfik lewat `entityType`/`entityId`, bukan foreign key, sehingga id sasarannya
dikumpulkan dari CPAR ini dan keturunannya: `Cpar`, `CparSection`, `CparActionItem`
(penanda barisnya tersimpan di `CparSection.data`), `MonitoringPeriod`, `MonitoringCheck`,
dan `ImprovementReport`.

**Satu yang tidak dapat diselesaikan.** Lampiran `CparInitialDocument` memakai id dokumen
yang **diminta** sebagai `entityId`, bukan id baris permintaannya — barisnya berkunci
gabungan `(cparId, initialDocumentId)` dan tidak punya id tunggal. Akibatnya dua CPAR pada
klaim yang sama yang meminta dokumen yang sama berbagi `(claimId, entityId)` yang identik,
dan tidak ada kolom yang memisahkan mereka. Yang dibatalkan karena itu hanya yang tidak
ambigu: dokumen yang diminta CPAR ini dan tidak diminta CPAR lain yang masih hidup pada
klaim yang sama. Yang dipakai bersama sengaja ditinggalkan — mencabutnya akan menghapus
berkas dari CPAR yang masih berjalan, kerusakan yang lebih besar daripada satu berkas yang
tertinggal. Memperbaikinya menuntut `cparId` pada `Attachment`, atau id tunggal pada
`CparInitialDocument`; keduanya perubahan skema di luar lingkup pembatalan.

**CparSection dan Verification sengaja tidak ikut.** Keduanya soft delete tetapi tidak
membawa `claimId`, jadi satu-satunya jalur membacanya adalah lewat relasi `cpar` — yang
sejak ADR 0002 sudah menyaring sendiri. Menandainya tidak mengubah satu pun layar, dan
membiarkannya menjaga catatan isi serta keputusan tetap utuh di basis data.

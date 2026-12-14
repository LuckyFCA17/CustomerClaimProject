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

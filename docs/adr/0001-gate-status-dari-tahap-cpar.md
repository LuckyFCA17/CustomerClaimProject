# Aksi berlingkup CPAR dijaga oleh tahap CPAR, bukan status klaim

Sejak satu klaim dapat memiliki beberapa CPAR, `Claim.status` berubah menjadi turunan —
ia melaporkan CPAR yang paling tertinggal. Penjaganya tidak ikut berubah: `can()` dan
`assertTransition` tetap membaca status agregat itu untuk aksi yang menyentuh **satu**
CPAR. Karena itu `ClaimContext` membawa `gateStatus`, yang untuk aksi `cpar.*` dan
`monitoring.*` berisi tahap CPAR yang sedang disentuh, dan untuk aksi `claim.*` berisi
status klaim sebenarnya.

## Considered Options

**Tabel transisi CPAR tersendiri.** Ditolak: `CparStatus` sudah memetakan satu-ke-satu ke
`ClaimStatus`, jadi tabel yang ada dapat dipakai apa adanya dengan memberinya nilai yang
benar. Tabel kedua hanya menambah sesuatu yang harus dijaga tetap sejalan dengan yang
pertama, dan tidak menyentuh `can()` yang juga membaca agregat.

**Biarkan.** Ditolak: ini bukan celah teoretis. Terbukti pada `can()` yang asli — CPAR B
yang masih `ISSUED` menahan klaim di `CPAR_ISSUED`, sehingga CPAR A yang sudah siap
**tidak dapat diverifikasi, dikirim final, maupun dimulai pemantauannya**. Departemen
tidak bisa bekerja sendiri-sendiri, padahal itulah alasan beberapa CPAR diadakan.

## Consequences

Satu field bermakna dua hal tergantung pemanggilnya. Itu wart, dan namanya sengaja
dipilih supaya terbaca: `gateStatus` tidak berpura-pura menjadi status klaim.

Arah sebaliknya ikut tertutup. Sebelumnya CPAR yang sudah `APPROVED` dapat dikirim ulang
ke verifikasi, karena yang diperiksa agregat; kini `CPAR_APPROVED` tidak ada pada daftar
status `cpar.submitFinal`, jadi ditolak.

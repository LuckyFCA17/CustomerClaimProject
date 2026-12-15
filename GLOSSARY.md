# NCC Portal — Customer Claim

Penanganan klaim mutu dari pelanggan PT Nifco Indonesia, dari klaim diterima sampai
perbaikannya terbukti efektif. Satu bounded context.

Definisi berbahasa Indonesia; nama istilah dibiarkan dalam bentuk yang dipakai sehari-hari
di lantai produksi dan di form ISO.

## Language

### Klaim

**Klaim**:
Keluhan mutu yang diterima dari pelanggan atas part yang dikirim NID.
_Avoid_: Komplain, case, tiket

**Fase Klaim**:
Lima keadaan yang benar-benar dimiliki **Klaim** sendiri dan berpindah karena tindakan
atas klaim itu: `DRAFT`, `PENDING_QA_HEAD_REVIEW`, `REVISION_REQUESTED`, `PUBLISHED`,
`IGNORED`.

**Kemajuan CPAR**:
Ringkasan tahap seluruh **CPAR** milik satu **Klaim**, dibaca dari **Lead CPAR**. Tujuh
nilainya bukan keadaan yang dimiliki klaim — tidak ada tindakan atas klaim yang
mengubahnya, dan tidak seorang pun menetapkannya.
_Avoid_: Status klaim (ambigu — bisa berarti **Fase Klaim**)

**Lead CPAR**:
**CPAR** yang paling tertinggal di antara seluruh CPAR satu **Klaim**, dan karenanya
mewakili klaim itu. Klaim berada di tahap pekerjaan yang belum selesai, bukan yang sudah.

### CPAR

**CPAR**:
Corrective & Preventive Action Report — permintaan resmi kepada satu **Departemen
Penanggung Jawab** untuk menemukan akar masalah sebuah **Klaim** dan menutupnya. Satu
klaim dapat menerbitkan lebih dari satu.

**Siklus**:
Hitungan putaran pengerjaan satu **CPAR**. Naik satu setiap kali CPAR dikembalikan lewat
**Revisi** atau satu **Periode** dinyatakan **Tidak Efektif**.
_Avoid_: Versi, revisi ke-

**Kapasitas**:
Peran yang menandatangani satu keputusan **Verifikasi**: QA Dept. Head, User Dept. Head,
Factory Manager, President Director. Berbeda dari role sistem — pemegang kapasitas User
Dept. Head ditunjuk saat CPAR diterbitkan, bukan disimpulkan dari jabatan.

**Verifikasi**:
Keputusan satu **Kapasitas** atas isi **CPAR** pada **Siklus** berjalan. CPAR disetujui
hanya bila keempat kapasitas memutuskan setuju.

**Revisi**:
Keputusan **Verifikasi** yang mengembalikan **CPAR** untuk diperbaiki. Menaikkan
**Siklus** dan membuka kembali seluruh section.
_Avoid_: Reject, tolak

**Pembatalan CPAR**:
Penarikan **CPAR** yang tidak seharusnya terbit — salah **Departemen Penanggung Jawab**,
atau klaimnya ternyata bukan tanggungan NID. Menyimpan alasan dan pelakunya. Wewenangnya
menyempit seiring **Kemajuan CPAR**: selama belum ada yang mengisi, QA sendiri boleh
membatalkan; begitu pengisian berjalan, hanya QA Dept. Head; dan setelah satu **Kapasitas**
memberi keputusan, tidak seorang pun — yang dipakai sejak titik itu adalah **Revisi**.
Nomor CPAR yang dibatalkan tidak pernah dipakai ulang, dan lembarnya tetap tampil di
halaman klaim supaya lubang pada urutan nomor punya penjelasan.
_Avoid_: Hapus CPAR

**Pengembalian ke Terbit**:
Keadaan **Klaim** yang seluruh **CPAR**-nya dibatalkan: klaim kembali ke **Fase Klaim**
"Terbit", yaitu keadaan sebelum ada CPAR sama sekali, dan pertanyaan siapa yang menangani
terbuka lagi — termasuk kemungkinan menutupnya tanpa CPAR. Satu-satunya keadaan di portal
ini yang membuat fase klaim mundur.
_Avoid_: Reset klaim, rollback

**Departemen Penanggung Jawab**:
Departemen yang diminta menjawab satu **CPAR** dan berhak mengisi section miliknya.

**CFT**:
Cross Functional Team — beberapa departemen menjawab satu **CPAR** bersama-sama, dipakai
ketika akar masalahnya melintasi batas departemen.

### Analisis akar masalah

**Occurrence**:
Mengapa cacat itu terjadi. Menunjuk ke satu proses pada alur proses.
_Avoid_: Why made, penyebab

**Outflow**:
Mengapa cacat itu lolos sampai ke pelanggan. Menunjuk ke proses lain pada alur yang sama.
_Avoid_: Why not detected, kebocoran

### Pemantauan

**Pemantauan CAPA**:
Pembuktian bahwa perbaikan sebuah **CPAR** benar-benar bekerja di produksi, dijalankan
setelah CPAR disetujui.

**Periode**:
Satu rentang pemantauan beserta tenggatnya, dinilai **Efektif** atau **Tidak Efektif**.

**Item Check**:
Hal yang akan diperiksa selama **Pemantauan CAPA**, ditetapkan di muka — sebelum ada
hasil yang bisa dilihat.

**Tidak Efektif**:
Penilaian satu **Periode** yang menyatakan perbaikan belum bekerja. Menaikkan **Siklus**
dan mengembalikan **CPAR** ke pengerjaan.

### Bukti dan dokumen

**Evidence**:
Berkas yang membuktikan satu pernyataan di dalam **CPAR** atau satu **Item Check**.
_Avoid_: Lampiran, attachment

**Gerbang Evidence**:
Penolakan pengiriman **CPAR** selama masih ada dokumen awal atau baris tindakan yang
belum punya **Evidence**. Penolakannya menyebut satu per satu apa yang kurang.

**Bad News Information Form**:
Isian tunggal tempat seluruh data **Klaim** dimasukkan. Lembar Quick Information, lembar
**CPAR**, lembar **Pemantauan CAPA**, dan A3 Improvement Report semuanya dirender dari
isian ini.

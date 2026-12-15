# Label status berbahasa Indonesia di layar, tetap Inggris di lembar cetak dan ekspor

`ClaimStatus` punya dua label, bukan satu: `label` yang dibaca orang di portal, dan
`sheetLabel` yang tercetak di lembar ISO. Yang pertama Indonesia, yang kedua Inggris.

| Status | `label` (layar, email) | `sheetLabel` (lembar cetak, ekspor Excel) |
|---|---|---|
| `PENDING_QA_HEAD_REVIEW` | Menunggu review QA Dept. Head | Pending QA Head review |
| `REVISION_REQUESTED` | Diminta revisi | Revision requested |
| `PUBLISHED` | Terbit | Published |
| `IGNORED` | Diabaikan | Ignored |
| `CPAR_ISSUED` | CPAR terbit, belum diisi | CPAR issued |
| `VERIFIED_CLOSED` | Selesai, terverifikasi | Verified closed |

## Kenapa dua, bukan satu

Permintaannya semula sederhana: "label status jadi bahasa Indonesia". Tetapi label yang
sama dipakai di dua tempat yang pembacanya berbeda.

Di layar dan di email, pembacanya staf NIFCO. Bahasa Indonesia yang mereka pakai sehari-hari
di lantai produksi membuat statusnya terbaca tanpa menerjemahkan dalam kepala.

Di lembar cetak, pembacanya **pelanggan** — dan lembar itu lembar ISO: Bad News
Information, Quick Information, CPAR, lembar pemantauan, A3 Improvement Report. Judul
bagiannya sudah Inggris sejak awal (`PROBLEM DESCRIPTION`, `SOCIALIZATION`,
`Customer approval`), dan dokumen yang separuh Inggris separuh Indonesia bukan dokumen yang
dikirim ke pelanggan. Hal yang sama berlaku pada ekspor Excel, yang dibuka orang di luar
portal.

## Considered Options

**Satu label, semuanya Indonesia.** Ditolak setelah melihat ke mana label itu mengalir:
lima route cetak dan satu ekspor. Mengubahnya berarti mengubah isi dokumen yang sudah
ditandatangani dan dikirim ke pelanggan — bukan perubahan tampilan melainkan perubahan isi.

**Satu label, semuanya Inggris.** Itu keadaan sebelumnya, dan justru yang diminta berubah.

**Menerjemahkan di tempat pemakaian.** Ditolak: fungsi penerjemah yang dipanggil di enam
tempat berbeda akan terlewat di tempat ketujuh, dan yang terlewat tidak terlihat sampai
ada pelanggan yang menerima lembar berbahasa campur.

## Consequences

Setiap status **wajib** punya keduanya, dan `Record<ClaimStatus, …>` yang memaksanya adalah
satu-satunya penjaga: status baru tidak akan dapat dikompilasi sebelum kedua labelnya diisi.

Siapa pun yang mengubah `label` harus tahu ia tidak sedang menyentuh lembar cetak — dan
sebaliknya. Dua uji sudah menjaga arah ini: mengganti `sheetLabel` kembali ke `label` pada
ekspor membuat uji ekspor gagal, dan itu sengaja, karena ekspor berbahasa Inggris memang
dikunci sejak sebelum perubahan ini.

Pilihan urutan pada daftar klaim ikut berganti nama dari "Status (urutan alur)" menjadi
**"Status (kronologis)"**. Alasannya bukan bahasa: urutan itu memang kronologis, sedangkan
status klaim diturunkan dari CPAR yang **paling tertinggal**. Nama lamanya menyiratkan
keduanya hal yang sama, padahal sebuah klaim dengan satu CPAR yang diminta revisi akan
terbaca lebih maju pada urutan kronologis daripada posisinya yang sebenarnya.

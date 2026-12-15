# Wewenang pembatalan CPAR menyempit seiring tahap, dan klaim bisa bergerak mundur

Membatalkan CPAR yang belum disentuh dan membatalkan CPAR yang sudah ditandatangani adalah
dua tindakan yang berbeda **jenis**, bukan berbeda derajat. Yang pertama koreksi
administratif; yang kedua membuang pekerjaan orang lain, dan lebih jauh lagi menghapus
catatan bahwa sebuah keputusan pernah diambil. Karena itu satu aturan tunggal tidak cukup.

| Tahap CPAR | Siapa yang boleh membatalkan | Yang ikut hilang |
|---|---|---|
| `ISSUED` | QA **dan** QA Dept. Head | Anggota CFT dan daftar dokumen awal. Belum ada yang mengisi apa pun |
| `IN_PROGRESS`, `REVISION` | QA Dept. Head saja | Isi tujuh section, evidence tiap baris tindakan, lembar CPAR berwatermark DRAFT yang sudah tercetak |
| `UNDER_VERIFICATION` ke atas | **tidak ada** | — |

ADMIN tidak termasuk pada tahap mana pun, sejalan dengan asumsi A-06: admin mengurus
sistem, bukan memutuskan apakah pekerjaan satu departemen layak dibuang.

## Kenapa garisnya tepat di `UNDER_VERIFICATION`

Mulai tahap itu isi CPAR bukan lagi pekerjaan yang sedang berjalan melainkan **pernyataan
yang sudah ditandatangani**: satu atau lebih dari empat kapasitas sudah memutuskan atasnya.
Menghapusnya menghapus catatan bahwa keputusan itu pernah diambil, dan auditor yang
bertanya "siapa menyetujui apa, kapan" tidak akan menemukan jejaknya — padahal itu persis
yang dijaga seluruh rancangan portal ini.

Jalurnya sudah ada untuk keadaan itu, dan bukan jalan memutar: **REVISE**. Siklus naik,
section terbuka kembali, dan keputusan lama tetap tersimpan sebagai riwayat.

## Considered Options

**Satu aturan untuk semua tahap — QA Dept. Head saja, kapan pun.** Ditolak. CPAR yang salah
alamat biasanya disadari dalam hitungan menit oleh orang yang menerbitkannya, yaitu QA
staff. Memaksanya menunggu persetujuan untuk membatalkan sesuatu yang belum berdampak
hanya menambah antrean, dan antrean yang tidak berguna adalah antrean yang dilewati dengan
cara lain.

**Mengizinkan pembatalan di tahap mana pun, asal beralasan.** Ditolak karena alasannya
bukan wewenang melainkan jejak audit — lihat di atas.

**Memeriksa tahap di dalam server action, bukan di matriks izin.** Ditolak. Aturannya akan
pecah dua: separuh di `PERMISSION_MATRIX`, separuh sebagai `if` di `cancelCpar`. Sejak awal
portal ini memegang satu sumber kebenaran RBAC, dan pengecualian pertama yang diizinkan
adalah yang membuat sumber itu berhenti bisa dipercaya. `ActionRule` karena itu memperoleh
bidang `roleStatuses` untuk penyempitan per role.

## Consequences

**Klaim dapat bergerak mundur keluar dari fase CPAR.** Membatalkan CPAR terakhir
mengembalikan klaim ke `PUBLISHED` — keadaan sebelum ada CPAR sama sekali. Ini
satu-satunya jalur mundur di seluruh portal, dan ia ada karena pembatalan memang
mengembalikan klaim ke pertanyaan yang belum terjawab: siapa yang menangani ini.

Syarat statusnya tidak bisa dilewatkan. Klaim `DRAFT`, yang menunggu review, yang diminta
revisi, dan yang sudah `IGNORED` juga tidak punya CPAR — tak satu pun boleh ikut tertarik
ke `PUBLISHED`. Karena itu `syncClaimStatus` memeriksa status klaimnya lebih dulu, bukan
hanya jumlah CPAR-nya.

**`IGNORED` terjangkau kembali, tanpa aturan tambahan.** Dari `PUBLISHED`, `claim.ignore`
memang sudah terbuka. Jadi klaim yang CPAR-nya dibatalkan seluruhnya dapat ditutup sebagai
Ignored lewat jalur biasa — bukan lewat pengecualian yang ditulis khusus untuk keadaan ini.
Itu disengaja: keadaan yang dapat dijelaskan dengan aturan yang sudah ada tidak perlu
aturan sendiri.

**Pembatalan dikabarkan ke penerima yang sama persis dengan `CPAR_REQUEST`** — orang di
departemen penanggung jawab dan tiap departemen CFT, milis departemennya, dengan QA Dept.
Head sebagai cc. Penerimanya sama karena orang yang diminta mengerjakan sesuatu adalah
orang yang harus tahu bahwa permintaan itu dicabut. Mengabarkan ke daftar yang lebih sempit
berarti ada departemen yang tetap mengisi CPAR yang sudah tidak ada.

**Alasan wajib, minimal 30 karakter**, sama seperti Ignore dan karena sebab yang sama:
nomor CPAR tidak pernah dipakai ulang, jadi pembatalan meninggalkan lubang permanen pada
urutan nomor, dan orang yang menemukan lubang itu setahun kemudian hanya punya kalimat itu
untuk tahu apa yang terjadi.

Konfirmasi terpisah sengaja tidak diminta. Yang menahan kekeliruan di sini adalah wewenang
bertingkat di atas, bukan satu kotak centang tambahan — dan tahap yang membolehkan
pembatalan sudah dibatasi sampai sebelum ada satu pun keputusan verifikasi.

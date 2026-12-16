# NCC Portal — NIFCO Customer Claim

Customer Complaint Handling Portal untuk **PT Nifco Indonesia (NID)**. Menggantikan alur manual
(Excel log + email + PDF manual) dengan satu record klaim hidup yang bergerak lewat *action button*
dari input sampai `Verified Closed`.

> **Status: Fase 8 — seluruh modul jalan.** Klaim bergerak penuh dari `DRAFT` sampai
> `VERIFIED_CLOSED` lewat UI: pengisian CPAR per role, rantai verifikasi empat kapasitas,
> siklus revisi, pemantauan efektivitas CAPA, dan jalur Not Effective yang memulangkan
> klaim ke pengisian. Kelima PDF §9 tercetak dan keempat belas notifikasi §8 terkirim
> (tiga di antaranya oleh pengingat terjadwal). Dilengkapi dashboard, daftar klaim
> tersaring, ekspor Excel, dan CRUD data acuan.
>
> Diuji oleh **439 unit test** (`pnpm test`) dan **12 uji E2E** (`pnpm test:e2e`) yang
> menjalankan satu klaim melewati seluruh rantai lewat peramban sungguhan, termasuk
> skenario Not Effective.
>
> Rujukan: [`GLOSSARY.md`](./GLOSSARY.md) (arti istilah domain), [`docs/adr/`](./docs/adr/)
> (alasan di balik keputusan yang sulit dibalik), dan [`ASSUMPTIONS.md`](./ASSUMPTIONS.md)
> (aturan bisnis yang diasumsikan). [`PLAN.md`](./PLAN.md) adalah **arsip** rencana awal —
> isinya sudah tidak cocok dengan kode dan tidak diperbarui lagi.
>
> **Baru menerima portal ini?** Mulai dari
> [`docs/onboarding-tim-it.md`](./docs/onboarding-tim-it.md) — peta dari CodeIgniter 3,
> tiga aturan yang tidak boleh dilanggar, dan lima latihan berurutan.

## Empat proses inti

1. **Issue Customer Claim Information** — pencatatan klaim, review & approval QA Head, distribusi
   notifikasi + PDF (*Bad News Information Form*, *Quick Information for Abnormal Part*).
2. **Issue Problem Countermeasure Request (CPAR)** — penetapan penanggung jawab dan penerbitan CPAR ID,
   atau penutupan klaim sebagai *Ignored*.
3. **CPAR Filling & Evidence Collection** — pengisian CPAR multi-departemen per section, upload evidence,
   rantai verifikasi berjenjang dengan siklus revisi.
4. **CAPA Implementation Monitoring** — monitoring efektivitas countermeasure sampai `Verified Closed`.

## Prinsip

- **Satu klaim = satu record hidup.** Semua dokumen adalah turunan data yang sama, bukan file terpisah.
- **Action button–driven.** Tombol muncul kondisional sesuai status × role.
- **Tidak ada state yang bisa dilompati.** Validasi transisi ada di server, bukan sekadar tombol disembunyikan.
- **Setiap perpindahan status** menulis `AuditLog` dan meng-enqueue notifikasi email.

## Tech stack

| Layer | Pilihan |
|---|---|
| Framework | Next.js 15 (App Router, Server Actions, TypeScript strict) |
| Styling | Tailwind CSS v4 + shadcn/ui |
| Database | MySQL 8.4 + Prisma ORM (driver adapter `@prisma/adapter-mariadb`) |
| Auth | Auth.js (NextAuth v5), credentials + bcrypt, session JWT |
| Form & validasi | react-hook-form + Zod (skema dipakai ulang client & server) |
| Tabel | TanStack Table (server-side) |
| Storage | lokal `/storage/uploads/{claimNo}/...`, diabstraksi `lib/storage.ts` |
| PDF | Puppeteer merender route `/print/[doc]/[id]` |
| Email | Nodemailer + React Email, dibungkus `lib/mailer.ts` |
| Cron | node-cron di worker terpisah (`worker/index.ts`) |
| Grafik | SVG ditulis langsung; tidak ada pustaka grafik |
| Testing | Vitest (state machine + Zod) · Playwright (E2E) |

## Setup

Prasyarat: Node.js ≥ 20.11, pnpm 10, Docker (untuk MySQL & MailHog).

```bash
pnpm install                  # postinstall menjalankan prisma generate
pnpm env:init                 # membuat .env dan mengisi AUTH_SECRET
pnpm db:up                    # MySQL :3306 + MailHog :8025
pnpm db:migrate               # terapkan migrasi
pnpm db:seed                  # role, departemen, pengguna, master data, 3 klaim contoh
pnpm dev                      # http://localhost:3000
```

| Layanan | Alamat | Kredensial |
|---|---|---|
| Portal | http://localhost:3000 | lihat [Akun demo](#akun-demo) |
| MySQL | `localhost:3306` | `ncc` / `ncc`, database `ncc_portal` |
| MailHog (SMTP) | `localhost:1025` | — |
| MailHog (web) | http://localhost:8025 | — |

Seluruh email portal mendarat di MailHog selama pengembangan dan tidak pernah keluar ke penerima sungguhan.

`pnpm env:init` tidak menimpa `.env` yang sudah ada; ia hanya mengisi `AUTH_SECRET` bila masih
kosong, jadi aman dijalankan ulang. Tambahkan `--force` untuk memutar nilainya — seluruh sesi
yang sedang berjalan akan ikut berakhir karena cookie lama tidak lagi dapat diverifikasi.
Bila `AUTH_SECRET` kosong, **setiap** login gagal dengan pesan yang menyebut variabel itu;
kegagalan non-kredensial lain (mis. basis data tidak terjangkau) dibedakan dari kata sandi
salah, dan rinciannya tercatat di log server.

<details>
<summary>Tanpa Docker (mis. container CI tanpa daemon)</summary>

Jalankan MySQL 8.4 langsung di host dengan kredensial yang sama, sehingga `DATABASE_URL`
di `.env.example` tetap berlaku apa adanya:

```bash
service mysql start
mysql -u root -e "CREATE DATABASE ncc_portal CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u root -e "CREATE USER 'ncc'@'%' IDENTIFIED BY 'ncc'; GRANT ALL ON ncc_portal.* TO 'ncc'@'%';"
```

MySQL 8 memakai `caching_sha2_password`, dan lewat koneksi **tanpa TLS** klien harus
mengambil kunci RSA server lebih dulu. Tanpa itu koneksi gagal dengan
`ER_CANNOT_RETRIEVE_RSA_KEY`, yang pesannya tidak menyinggung TLS sama sekali. Dua jalan
keluarnya, dan yang pertama lebih disukai:

```
?ssl=true                      # benar di jaringan pabrik
?allowPublicKeyRetrieval=true  # hanya untuk localhost / jaringan tepercaya
```

Untuk SMTP, jalankan penangkap bawaan repo di terminal terpisah:

```bash
pnpm mail:sink        # SMTP :1025 → ./.mail, penampil web :1080
```

Email tidak pernah diteruskan ke mana pun. Isinya tersimpan sebagai `.eml` dan dapat dibaca
di <http://localhost:1080>, termasuk dari ponsel di jaringan yang sama.
</details>

<details>
<summary>Menjalankan di Android lewat Termux</summary>

Portal berjalan di Termux, tetapi **dua komponen butuh binary native yang tidak tersedia di
Android**, jadi ada bagian yang tidak berfungsi. Ketahui ini dulu sebelum memasang:

| Komponen | Di Termux | Sebabnya |
|---|---|---|
| Next.js, Prisma Client, Auth.js | **jalan** | Prisma 7 memakai query compiler WASM, bukan engine Rust |
| MariaDB | **jalan** | tersedia sebagai paket Termux; MySQL sendiri tidak |
| Penangkap SMTP + template email | **jalan** | JavaScript murni |
| `prisma migrate` | **tidak** | schema-engine hanya ada untuk Linux glibc → pakai `pnpm db:apply-sql` |
| Kompresi foto (`sharp`) | **opsional** | prebuilt-nya glibc; tanpa sharp foto tersimpan tanpa kompresi |
| Cetak PDF (Puppeteer) | **jalan** | perlu `pkg install x11-repo && pkg install chromium`; binernya bernama `chromium-browser`, bukan `chromium` |

Artinya: pencatatan klaim, review, CPAR, RBAC, email, dan pencetakan PDF berfungsi penuh di
ponsel. Yang hilang hanyalah `prisma migrate` — digantikan `pnpm db:apply-sql` — dan kompresi
foto. Bila Chromium sengaja tidak dipasang, pencetakan gagal tanpa membatalkan perpindahan
status klaim, dan halaman klaim menyebutkan alasannya.

```bash
# 1. Paket dasar
pkg update && pkg upgrade
pkg install nodejs-lts mariadb git
#    Chromium hanya dibutuhkan untuk cetak PDF, dan besar (±400 MB). Lewati bila tidak perlu;
#    portal tetap jalan dan menyebutkan alasan PDF-nya tidak terbit.
pkg install x11-repo -y && pkg install chromium -y
npm install -g pnpm

# 2. Nyalakan MariaDB (Termux tidak punya root, jadi datadir ada di $PREFIX)
#    MariaDB, bukan MySQL: hanya MariaDB yang tersedia sebagai paket Termux. Keduanya
#    berbicara protokol yang sama dan driver `mariadb` melayani keduanya; bacalah catatan
#    perbedaannya di bawah blok ini.
mysql_install_db
mariadbd-safe -u $(whoami) &
sleep 5
# Basis data dan akunnya dibuat lewat `pnpm db:setup` di langkah 6, bukan dengan tangan.
# Alasannya bukan kenyamanan: perintah `mysql` tanpa host memakai socket lokal, dan di
# Termux socket itu sering tidak pernah dibuat — perintahnya berhenti dengan ERROR 2002
# sebelum menyentuh server, dan keluarannya tidak menyerupai kegagalan penyiapan.

# 3. Ambil kode ke folder bernama ncc-portal — bukan CustomerClaimProject.
#    Namanya sengaja dibedakan: `git clone` yang tidak sengaja dijalankan dari dalam
#    folder bernama sama menghasilkan CustomerClaimProject/CustomerClaimProject, dan
#    sesudah itu `cd CustomerClaimProject` mendarat di salinan yang salah tanpa
#    ada yang terlihat keliru.
cd ~
git clone https://github.com/LuckyFCA17/CustomerClaimProject.git ncc-portal
cd ~/ncc-portal
git checkout claude/nid-customer-claim-portal-tcippa
pwd                           # harus /data/data/com.termux/files/home/ncc-portal

# 4. Pasang dependensi. Lewati build script supaya sharp tidak menggagalkan install.
#    `--ignore-scripts` ikut melewati postinstall, jadi KEDUA pembangkit di bawah harus
#    dijalankan sendiri. Yang kedua sering terlupa, dan gejalanya bukan pesan yang jelas
#    melainkan build gagal dengan "Cannot find module '@/generated/soft-delete-relations'".
pnpm install --ignore-scripts
pnpm exec prisma generate
node scripts/generate-soft-delete-relations.mjs

# 5. Siapkan .env (AUTH_SECRET dibuatkan otomatis)
pnpm env:init

# 6. Siapkan basis data dan akunnya, terapkan migrasi, lalu isi data awal
pnpm db:setup
pnpm db:apply-sql
pnpm db:seed

# 7. Jalankan — dua proses, masing-masing di sesi Termux sendiri
#    (geser dari tepi kiri → NEW SESSION untuk membuka sesi kedua)
pnpm mail:sink                # sesi 1 · penangkap SMTP :1025 + penampil :1080
pnpm boot                     # sesi 2 · http://localhost:3000
```

<details>
<summary>Memutakhirkan pemasangan Termux yang sudah memakai PostgreSQL</summary>

Portal ini sebelumnya memakai PostgreSQL. Pemasangan lama tidak dapat dipakai apa adanya:
skema, migrasi, dan driver-nya semua berganti. Urutannya begini, dan **data lama tidak ikut
berpindah** — lihat catatan di bawah.

```bash
cd ~/ncc-portal
git pull
git checkout claude/nid-customer-claim-portal-tcippa

# 1. Pasang dan nyalakan MariaDB (PostgreSQL boleh dibiarkan; portnya berbeda)
pkg install mariadb
mysql_install_db
mariadbd-safe -u $(whoami) &
sleep 5

# 2. Dependensi berubah: @prisma/adapter-mariadb + mariadb masuk, pg keluar
pnpm install --ignore-scripts
pnpm exec prisma generate
node scripts/generate-soft-delete-relations.mjs

# 3. Ubah DATABASE_URL di .env dengan tangan.
#    `pnpm env:init` TIDAK menimpa .env yang sudah ada, jadi baris lama akan tetap
#    menunjuk postgresql:// dan portal gagal menyala tanpa menyebut sebabnya.
#    Baris barunya:
#      DATABASE_URL="mysql://ncc:ncc@127.0.0.1:3306/ncc_portal"

# 4. Siapkan basis data dan akunnya, bangun skema, lalu isi data awal
pnpm db:setup
pnpm db:apply-sql
pnpm db:seed

# 5. Periksa sebelum menjalankan
pnpm checkup
```

**Data lama tidak ikut berpindah.** Isi basis data PostgreSQL tetap di sana dan tidak
disentuh, tetapi tidak ada jalur otomatis memindahkannya: nama tipe, bentuk enum, dan
enam kolom daftar semuanya berubah bentuk. Bila ada klaim yang perlu dipertahankan,
catat nomornya sebelum pindah dan masukkan ulang lewat portal — jumlahnya pada basis data
pengembangan biasanya kecil, dan memasukkannya ulang jauh lebih murah daripada menulis
skrip pemindahan sekali pakai yang tidak akan pernah diuji.

PostgreSQL boleh dicopot setelah yakin tidak ada yang dibutuhkan: `pkg uninstall postgresql`.

</details>

**Pengembangan di Termux memakai MariaDB, produksi memakai MySQL 8.4.** Perbedaannya
ditanggung driver dan Prisma, bukan oleh kode portal: skema dibangkitkan Prisma, collation
`utf8mb4_unicode_ci` ada di keduanya, dan satu-satunya SQL tulisan tangan — pencacah nomor
di `lib/numbering.ts` — memakai `ON DUPLICATE KEY UPDATE` dan `LAST_INSERT_ID()` yang
berperilaku sama. Yang **tidak** teruji di MariaDB adalah autentikasi
`caching_sha2_password`, karena MariaDB tidak memakainya; itu hanya muncul di produksi.

`pnpm boot` adalah satu-satunya perintah yang perlu diingat untuk memakai portal. Ia
memeriksa MySQL, membangun ulang **hanya bila kodenya lebih baru daripada hasil
build**, lalu melayani dalam mode produksi. Jangan pakai `pnpm dev` di ponsel — alasannya
di bagian *Unggah foto gagal* di bawah.

Buka `http://localhost:3000` di peramban ponsel yang sama. Masuk dengan akun demo di bawah.

Jalankan `termux-wake-lock` lebih dulu bila layar akan dimatikan: tanpa itu Android
menghentikan proses latar belakang dan server ikut mati.

Setiap kali Termux dibuka ulang, MariaDB perlu dinyalakan lagi — langkah 1–6 cukup
sekali seumur pemasangan:

```bash
termux-wake-lock
mariadbd-safe -u $(whoami) &                    # lewati bila sudah jalan
cd ~/ncc-portal && pnpm boot
```

> Jalur ditulis lengkap dengan `~/`, bukan `cd ncc-portal`. Perintah relatif bergantung
> pada posisi Anda saat mengetiknya, dan bila ada folder bernama mirip di dekatnya — sisa
> klon lama, misalnya — ia mendarat di sana. Gejalanya: `Command "boot" not found`,
> karena salinan lama itu belum punya skripnya.

### `Command "boot" not found` — Anda berada di salinan yang salah

Gejalanya: `pnpm boot`, `pnpm checkup`, `pnpm db:seed` semuanya menjawab *not found*,
padahal skripnya jelas ada di `package.json`. Sebabnya bukan skripnya hilang — Anda
sedang berdiri di **folder lain**.

Ini terjadi bila `git clone` pernah dijalankan dari dalam folder bernama sama, sehingga
tersusun bersarang:

```
~/CustomerClaimProject/                      ← klon lama, tidak pernah di-pull lagi
~/CustomerClaimProject/CustomerClaimProject/ ← proyek yang sebenarnya
```

`cd CustomerClaimProject` dari home mendarat di yang **luar**. Periksa dulu:

```bash
pwd                        # Anda ada di mana?
ls package.json            # ada?
grep '"boot"' package.json # skripnya ada?
```

Rapikan sekali, lalu masalahnya tidak dapat terulang karena namanya tidak lagi sama:

```bash
cd ~
mv CustomerClaimProject/CustomerClaimProject ncc-portal   # selamatkan yang benar
rm -rf CustomerClaimProject                               # buang klon lama
cd ~/ncc-portal
pnpm repair && pnpm install && pnpm typecheck && pnpm boot
```

`mv` di sini hanya mengganti nama di sistem berkas yang sama — berjalan seketika, dan
`.env`, `storage/`, serta `node_modules` ikut terbawa utuh. Yang dibuang hanyalah klon
lama di luarnya.

**Periksa juga ke dalam.** Salinan yang tersimpan *di dalam* proyek lebih sulit dilihat.
Tandanya: `tsc` melaporkan galat pada jalur berawalan nama folder lain, dan nomor
barisnya tidak cocok dengan berkas yang sedang Anda buka —

```
CustomerClaimProject/src/emails/types.ts:45:14 - error TS2741: …
```

padahal Anda berada di `~/ncc-portal`. Berkas itu ada di
`~/ncc-portal/CustomerClaimProject/`. Buang:

```bash
pnpm checkup                       # menyebutkan salinan di dalam maupun di atas proyek
rm -rf ~/ncc-portal/CustomerClaimProject
```

Sejak `tsconfig.json` menyebut foldernya satu per satu alih-alih menyapu `**/*.ts`,
salinan seperti itu tidak lagi ikut dikompilasi — tetapi tetap sebaiknya dibuang.

### "Email atau kata sandi salah" padahal akunnya benar

Layar login sengaja menjawab satu kalimat yang sama untuk tiga keadaan — email tidak
terdaftar, akun dinonaktifkan, dan kata sandi salah — supaya tidak membocorkan email mana
yang ada di sistem. Benar untuk pemakai, tetapi membuat pemiliknya ikut buta. Pisahkan
dengan:

```bash
pnpm login:check dimas.prayoga@nifco.co.id    # cek satu akun
pnpm login:check --list                        # seluruh akun dan status aktifnya
```

Ia memakai Prisma Client dan bcrypt yang sama dengan `authorize()`, lalu menyebutkan
langkah mana yang gugur. Tiga jawaban yang paling sering muncul:

| Temuan | Artinya |
|---|---|
| `tabel User kosong` | migrasi sudah jalan tetapi seed belum. Jalankan `pnpm db:seed` — aman diulang. Sejak versi ini `pnpm boot` menolak menyala dalam keadaan itu. |
| `akun dinonaktifkan` | bukan soal kata sandi; aktifkan lewat **Data acuan → Pengguna** |
| `Gagal menghubungi basis data` | galat itu juga yang ditangkap Auth.js dan muncul sebagai "kata sandi salah" |

> **Spasi dari papan ketik ponsel.** Alamat yang benar tetapi membawa spasi di ujungnya
> dulu ditolak sebagai format tidak valid, lalu muncul di layar sebagai "Email atau kata
> sandi salah" — tanpa petunjuk bahwa yang salah hanyalah sebuah spasi. Sejak
> `src/schemas/auth.ts` menormalkan alamat sebelum memvalidasinya, spasi dan huruf besar
> tidak lagi menggagalkan login.

### Unggah foto gagal: "Failed to fetch"

Gejalanya menyesatkan. Saat memori menipis, Next mode dev **me-restart dirinya sendiri**:

```
⚠ Server is approaching the used memory threshold, restarting...
```

Restart itu memutus semua koneksi yang sedang berjalan, termasuk POST unggahan foto. Di
peramban, permintaan yang terputus tidak pernah menerima status HTTP apa pun, sehingga
muncul sebagai `TypeError: Failed to fetch` pada `fetchServerAction` — bukan sebagai pesan
kehabisan memori, dan bukan bug pada kode unggahnya.

Terukur pada portal ini: mode dev menempati **±1.723 MB** dalam keadaan diam, sedangkan
mode produksi **±287 MB** dan memuncak di **±343 MB** saat menerima foto 4,65 MB. Gunakan
**mode produksi**, bukan `pnpm dev`:

```bash
pnpm boot       # build bila perlu, lalu start
```

`pnpm boot` menjalankan `tsc` lebih dulu sebagai gerbang murah, lalu membangun dengan
pemeriksaan Next dimatikan supaya `tsc` tidak berjalan dua kali. Alasannya ongkos gagal,
bukan ongkos berhasil — terukur pada portal ini:

| Langkah | Puncak memori | Durasi |
|---|---|---|
| `next build` dengan type check + lint | 1.649 MB | 72 detik |
| `next build` tanpa keduanya | 1.699 MB | 60 detik |
| `tsc --noEmit` sendirian | **456 MB** | **3 detik** |

Baris kedua penting: melewati type check **tidak menghemat memori sama sekali** — yang
berat adalah kompilasinya. Nilainya ada di baris ketiga: galat tipe ketahuan dalam 3 detik
pada 456 MB, bukan sesudah 72 detik pada 1.649 MB.

Tiga perintah dan kapan memakainya — `pnpm boot` memilihkan dua yang terakhir:

| Perintah | Memori | Kapan |
|---|---|---|
| `pnpm dev` | ±1.723 MB **terus-menerus** | hanya saat menulis kode di mesin ber-RAM besar |
| `pnpm build` | ±1.560 MB, sekali | otomatis dijalankan `pnpm boot` bila kode lebih baru |
| `pnpm start` | ±287 MB (±343 MB saat unggah foto) | melayani; inilah yang dipakai sehari-hari |

`pnpm checkup` memeriksa sisa memori perangkat dan memperingatkan lebih dulu bila mode dev
tidak akan muat.

### Build gagal, atau menyajikan kode lama

Dua sebab, keduanya tidak menyebut dirinya sendiri di pesan galat.

**Salinan proyek ganda.** `git clone` yang dijalankan dari dalam folder bernama sama
menghasilkan `CustomerClaimProject/CustomerClaimProject`. Yang luar tidak pernah di-`git
pull` lagi, dan Next — yang menyimpulkan akar workspace dari posisi `pnpm-lock.yaml`
terdekat ke atas — ikut membaca salinan basi itu. Gejalanya: build gagal menyebut nomor
baris yang **tidak cocok** dengan berkas yang sedang Anda buka. Periksa dan bersihkan:

```bash
ls ~/pnpm-lock.yaml ~/CustomerClaimProject/pnpm-lock.yaml 2>/dev/null
rm -rf ~/CustomerClaimProject/node_modules ~/CustomerClaimProject/pnpm-lock.yaml
pnpm checkup          # memperingatkan bila masih ada salinan di folder induk
```

`outputFileTracingRoot` di `next.config.ts` sudah mengunci akar workspace ke folder
proyek, jadi peringatan "inferred your workspace root" tidak muncul lagi.

**Cache build basi.** `.next/cache` menyimpan hasil kompilasi lama, termasuk peta sumber
yang memetakan galat ke nomor baris versi lama. Setelah `git pull` yang jauh, hapus dulu:

```bash
rm -rf .next
pnpm serve
```

**`git pull` yang tidak selesai.** Di perangkat yang membunuh proses saat memori menipis,
pull dapat berhenti di tengah dan meninggalkan working tree campur: sebagian berkas sudah
versi baru, satu-dua tertinggal di versi lama. Gejalanya muncul jauh dari sebabnya —
build gagal dengan *type error* tentang properti yang "hilang", padahal di repositori
properti itu ada dan ditambahkan pada commit yang sama dengan pemakainya. Contoh nyata:

```
src/emails/types.ts:45:14
Type error: Property 'CPAR_EVIDENCE_REQUEST' is missing in type '{ … }'
            but required in type 'Record<NotificationType, string>'.
```

Tanda yang paling jelas: **nomor baris pada pesan galat tidak cocok dengan berkas yang
Anda buka**, dan galatnya menyangkut kode yang tidak pernah Anda sunting. Pada satu kasus
nyata, dua berkas berasal dari dua keadaan berbeda sekaligus — satu persis commit dari 23
Oktober, satu lagi tidak cocok dengan commit mana pun karena tertulis separuh.

Tidak ada pesan git yang muncul belakangan untuk memberi tahu bahwa checkout-nya tidak
utuh. `pnpm checkup` menyebutkannya, dan `pnpm repair` memperbaikinya:

```bash
pnpm repair --dry-run    # tunjukkan berkas mana yang akan dikembalikan
pnpm repair              # fetch → reset --hard → clean → buang .next
pnpm install             # bila package.json ikut berubah
pnpm typecheck           # 3 detik; hijau berarti isi folder sudah utuh
pnpm boot
```

`pnpm repair` aman diulang — dan memang perlu diulang bila ia sendiri ikut terbunuh di
tengah, yang pada perangkat ini bukan hal aneh.

> `git reset --hard` membuang suntingan lokal pada berkas ter-track. Pada salinan yang
> hanya dipakai menjalankan portal itu memang yang diinginkan; bila ada suntingan yang
> ingin disimpan, `git stash` lebih dulu.

Catatan terkait: bila peramban tidak menyediakan `OffscreenCanvas`/`createImageBitmap`,
foto **tidak diperkecil** sebelum dikirim dan melintas utuh — portal menampilkan
peringatan "Foto dikirim tanpa diperkecil" sekali per sesi agar sebabnya terlihat.

> **Setiap kali setelah `git pull`:**
>
> ```bash
> pnpm install          # bila package.json berubah
> pnpm serve            # prisma generate + migrasi + build + start
> ```
>
> `pnpm serve` menyelaraskan ketiga hal yang dapat tertinggal setelah `git pull` —
> Prisma Client, isi basis data, dan hasil build — lalu menjalankan portalnya. Ketiganya
> pernah menjadi sebab kegagalan yang berbeda-beda dan tidak satupun menyebut langkah
> yang terlewat, jadi digabung menjadi satu perintah yang tidak bisa setengah dijalankan.
> `pnpm build` dan `pnpm start` sendiri **tidak** menerapkan migrasi.
>
> **`prisma generate` wajib setiap kali `prisma/schema.prisma` berubah**, bukan hanya saat
> `package.json` berubah. Folder `src/generated` tidak ikut di-commit, jadi `git pull`
> tidak pernah membawanya — ia hanya berubah ketika perintah itu dijalankan. Client yang
> tertinggal tidak mengekspor enum baru, dan impor yang `undefined` meledak jauh di dalam
> Zod sebagai `Cannot convert undefined or null to object`, galat yang sama sekali tidak
> menyebut Prisma. `pnpm serve` sudah menjalankannya lebih dulu, dan `pnpm checkup`
> menyebutkan enum mana yang hilang bila sempat terlewat.
>
> `pnpm start` menyajikan isi `.next` apa adanya, jadi route yang baru ditarik belum ada
> di sana sampai `pnpm build` dijalankan lagi — gejalanya **menu yang 404 padahal kodenya
> sudah ada**. Tidak ada yang memberi tahu; build basi tetap melayani permintaan seolah
> normal. `pnpm serve` menggabungkan keduanya supaya langkahnya tidak bisa terlewat, dan
> `pnpm checkup` memperingatkan bila kode lebih baru daripada hasil build atau bila ada
> migrasi yang belum diterapkan.

Alasannya memori. `next dev` membawa compiler dan menyimpan hasil kompilasi tiap route
yang dibuka, sehingga pemakaiannya terus naik; mode produksi menyajikan berkas yang sudah
jadi. Diukur pada proyek ini:

| Mode | RSS |
|---|---:|
| `pnpm dev`, baru menyalakan, halaman login saja | 820 MB |
| `pnpm dev`, setelah membuka halaman CPAR | 1.270 MB |
| `pnpm dev`, sesi panjang dengan banyak route | 1.821 MB |
| `pnpm start`, halaman login saja | 223 MB |
| `pnpm start`, setelah mengunggah foto 8,5 MiB | 370 MB |

Android menutup proses latar belakang begitu memori menipis, dan unggahan adalah lonjakan
yang memicunya: berkasnya ditahan utuh di memori saat diterima, lalu disalin lagi saat
dikompres. Pada `pnpm dev` yang sudah memakai 1,3 GB, lonjakan itu cukup untuk membuat
Android menghentikan Termux — sesi tertutup tanpa pesan galat, karena memang bukan proses
itu yang memutuskan berhenti.

Khusus foto, lonjakan itu sudah dipangkas di sisi pengirim: peramban memperkecil gambar
ke 1600px sebelum mengunggahnya (`lib/image-downscale.ts`), jadi yang melintas tinggal
ratusan kilobyte alih-alih beberapa megabyte. Pada uji di sini, 8,53 MiB turun menjadi
926 KB — sekitar sepersepuluh. Server tetap memperkecil dan memeriksa ulang, karena
pemeriksaan di peramban bukan pengaman.

Jalankan juga `termux-wake-lock` sebelum layar dimatikan.

**Tidak bisa login?** Jalankan `pnpm checkup`. Satu perintah itu memeriksa posisi folder,
`.env`, koneksi basis data, migrasi, seed, dan SMTP sekaligus, lalu menyebut perintah
perbaikannya. Penyebab tersering di Termux adalah MariaDB yang belum dinyalakan
ulang setelah ponsel di-restart.

### Membuka dari peramban Android

Server `pnpm dev` sudah mendengarkan di semua antarmuka — barisnya tercetak saat start:

```
- Local:    http://localhost:3000
- Network:  http://10.81.151.112:3000    ← alamat untuk perangkat lain
```

| Dari mana | Alamat |
|---|---|
| Peramban di ponsel yang sama dengan Termux | `http://localhost:3000` |
| Ponsel, tablet, atau laptop lain di Wi-Fi yang sama | alamat **Network** di atas |

**Kosongkan `AUTH_URL` di `.env` sebelum mengakses dari perangkat lain.** Bila diisi
`http://localhost:3000`, Auth.js memakai host itu untuk seluruh redirect: login dari
peramban di perangkat lain berhasil di sisi server, lalu dilempar ke `localhost` milik
perangkat itu sendiri — dan gagal **tanpa pesan apa pun di layar**, hanya kembali ke
halaman login. Dibiarkan kosong, portal mengikuti host yang dipakai pengunjung.
`pnpm checkup` memperingatkan bila `AUTH_URL` masih menunjuk ke localhost.

Agar tautan "Open in portal" di email juga dapat dibuka dari perangkat itu, isi
`APP_URL` dengan alamat Network yang sama, lalu jalankan ulang server.

Catatan Wi-Fi: sebagian jaringan kantor dan hotspot mengaktifkan *client isolation*,
sehingga perangkat tidak dapat saling menghubungi. Bila alamat Network tidak terbuka
padahal `pnpm checkup` hijau, coba lewat hotspot ponsel.

Dua pesan yang tampak menakutkan padahal bukan kegagalan:

| Pesan | Artinya |
|---|---|
| `Can't start server: Bind on TCP/IP port … Address already in use` di `$PREFIX/var/lib/mysql/*.err` | Server **lama** masih memegang port 3306, dan tiap `mariadbd-safe` sesudahnya gugur diam-diam. Gejalanya menyesatkan: portal tetap tersambung — ke server lama itu — tetapi `CREATE DATABASE` gagal dengan `errno 2`, karena datadir-nya sudah dibangun ulang di bawahnya. Matikan menurut PID (`pgrep -a mariadbd`, `kill -9 <PID>`), pastikan `pgrep` kosong, baru nyalakan lagi |
| `ERROR 2002 … Can't connect to local server through socket … (2)` | Perintah `mysql`/`mariadb` mencari **socket lokal** yang tidak ada, padahal servernya jalan dan melayani TCP. Tambahkan `--protocol=TCP -h 127.0.0.1 -P 3306` pada perintahnya. Yang gagal hanya klien baris perintah; portal memakai TCP dan tidak terpengaruh |
| `Another MariaDB daemon already running` · `mysqld_safe … already exists` | MariaDB **sudah** jalan. Pastikan dengan `mysqladmin -u $(whoami) ping`, lalu lanjutkan |
| `Starting mariadbd daemon … ended` segera setelah pesan di atas | Yang gagal adalah menyalakan server **kedua**, bukan yang pertama |

Sebaliknya, pesan yang sering terlewat: `pnpm` apa pun yang dijalankan dari luar folder
proyek berhenti dengan "No package.json found". Bila itu terjadi pada langkah 6, tabel
tidak pernah terbentuk dan gejalanya baru muncul saat login. `pnpm checkup` mencetak folder
kerjanya di baris pertama supaya hal ini kelihatan.

Bila `doctor` melaporkan tabel inti tidak ada padahal migrasi tercatat sudah
diterapkan, catatan migrasi tidak lagi sejalan dengan isi basis data:

```bash
pnpm db:apply-sql --repair   # ulangi dari awal; schema harus sudah kosong
pnpm db:apply-sql --reset    # bangun ulang dari nol — SELURUH DATA HILANG
pnpm db:seed
```

`pnpm db:apply-sql` menjalankan berkas `prisma/migrations/*/migration.sql` yang sama persis dengan
yang dipakai `prisma migrate`, satu migrasi satu transaksi, lalu mencatatnya di `_prisma_migrations`
dengan checksum yang sama. Basis data hasilnya tetap dianggap mutakhir oleh `prisma migrate status`
di mesin biasa — bukan jalur bercabang yang nanti bentrok. Perintah ini idempotent dan punya
`--dry-run`.

Bila ingin kompresi foto aktif, pasang `libvips` lebih dulu lalu bangun sharp dari sumber:

```bash
pkg install libvips build-essential python
pnpm rebuild sharp
```

Tanpa itu foto tetap terunggah, hanya saja disimpan apa adanya tanpa diperkecil ke 1600px.
</details>

### Perintah

| Perintah | Kegunaan |
|---|---|
| `pnpm dev` | Server pengembangan |
| `pnpm build` | Build produksi |
| `pnpm typecheck` | `tsc --noEmit` (TypeScript strict, tanpa `any`) |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit test Vitest |
| `pnpm test:e2e` | E2E Playwright — basis data `*_e2e` sendiri, server mode produksi di port 3100 |
| `pnpm db:up` / `pnpm db:down` | Menyalakan/mematikan MySQL + MailHog |
| `pnpm db:migrate` | `prisma migrate dev` |
| `pnpm db:seed` | Mengisi data awal (idempotent) |
| `pnpm db:studio` | Prisma Studio |
| `pnpm db:reset` | Menghapus database dan menjalankan ulang migrasi + seed |
| `pnpm db:setup` | Membuat basis data dan akun portal, lalu **membuktikan** portal bisa masuk; aman diulang. `--admin-user=`, `--admin-password=` bila akun pengelolanya bukan root |
| `pnpm db:apply-sql` | Menerapkan migrasi tanpa schema-engine (untuk Termux); `--dry-run`, `--repair`, `--reset` |
| `pnpm env:init` | Membuat `.env` dari `.env.example` dan mengisi `AUTH_SECRET` |
| `pnpm checkup` | Memeriksa folder, salinan liar, umur build, memori, `.env`, basis data, migrasi, seed, dan SMTP |
| `pnpm repair` | Menyamakan isi folder dengan commit terakhir di remote dan membuang `.next`; `--dry-run` menunjukkan dulu |
| `pnpm boot` | **Perintah utama untuk memakai portal**: cek basis data dan keberadaan akun, `tsc` sebagai gerbang murah, build bila kode lebih baru, lalu `start`; `--force` memaksa build |
| `pnpm serve` | `prisma generate` → migrasi → `build` → `start`; selalu membangun ulang |
| `pnpm mail:sink` | Penangkap SMTP lokal di port 1025 + penampil email di 1080 |
| `pnpm mail:test` | Mengirim satu contoh dari tiap template email; `--to`, `--only`, `--dry`, `--list` |
| `pnpm mail:width` | Mengukur ke-15 template di 320/360/414px; gagal bila ada yang meluap |
| `pnpm upload:check` | Menguji jalur simpan unggahan tanpa peramban; `--mb N` |
| `pnpm login:check <email>` | Memeriksa satu akun langsung ke basis data; `--list`, `--password` |
| `pnpm reminders` | Menjalankan tiga pengingat terjadwal lewat portal yang sedang hidup |

### Pengingat terjadwal

Tiga notifikasi tidak dipicu perpindahan status, melainkan berlalunya waktu (§8 #6, #8, #12):

| Pengingat | Kapan | Penerima |
|---|---|---|
| CPAR lewat tenggat | tiap hari, `dueDate` terlewat dan CPAR belum dikirim | departemen penanggung jawab + CFT, cc QA |
| CPAR menunggu keputusan | tiap hari, siklus verifikasi terbuka ≥ 2 hari | kapasitas verifier yang belum memutuskan |
| Periode jatuh tempo besok | tiap hari, periode pemantauan jatuh tempo H+1 | departemen penanggung jawab, cc Factory Manager |

Pemicunya sebuah route, bukan proses worker tersendiri: yang pasti berjalan di lingkungan sasaran
hanyalah server portalnya, dan proses kedua hanya menambah satu hal lagi yang bisa mati diam-diam.

```bash
pnpm env:init          # mengisi REMINDER_TOKEN bila masih kosong
pnpm reminders         # jalankan sekarang
```

Untuk menjadwalkannya, panggil alamatnya sekali sehari. Pada Linux dengan `crontab -e`:

```cron
0 8 * * * cd /path/ke/CustomerClaimProject && /usr/bin/pnpm reminders >> /tmp/ncc-reminders.log 2>&1
```

Pada Termux, `termux-job-scheduler` hanya dapat memanggil sebuah URL, jadi tokennya ikut di alamat:

```bash
termux-job-scheduler --period-ms 86400000 \
  --script "$PREFIX/bin/curl -fsS -X POST 'http://127.0.0.1:3000/api/reminders?token=TOKEN_ANDA'"
```

Dijalankan berapa kali pun hasilnya sama. `dedupeKey` tiap pengingat memuat tanggal hari ini, jadi
email kedua pada hari yang sama tidak pernah diantrekan — menjalankannya tiga kali tetap satu email
(§8 kriteria penerimaan #5). Tanpa `REMINDER_TOKEN` alamat itu menolak semua panggilan: token yang
lupa diisi tidak boleh berarti siapa pun boleh memicunya.

### Catatan komponen UI

`ui.shadcn.com` diblokir oleh network policy lingkungan pengembangan ini, sehingga CLI `shadcn add`
tidak bisa mengambil komponen. Karena shadcn/ui memang berupa komponen *copy-paste* ke dalam repo,
komponennya ditulis langsung di `src/components/ui/` di atas primitif Radix dari npm — bentuknya sama
dengan keluaran CLI. `components.json` tetap disediakan agar `pnpm dlx shadcn@latest add <komponen>`
langsung bisa dipakai di jaringan yang tidak memblokir host tersebut.

## Dokumen dan email

Setiap klaim yang dikirim mencetak dua PDF A4 lewat Puppeteer, yang merender route
`/print/[doc]/[id]` — halaman React biasa, bukan penyusun PDF terpisah. Satu sumber tata letak
untuk layar dan kertas, sehingga `?preview=1` di peramban memang menggambarkan hasil cetaknya.

| Dokumen | Format | Isi |
|---|---|---|
| Bad News Information | A4 **mendatar** | Form 5 (R3) PR-QA-ISO-07 — Quality Alert, lengkap dengan grid sosialisasi operator |
| Quick Information for Abnormal Part | A4 tegak | Foto besar berdampingan untuk ditempel di line produksi |
| Corrective & Preventive Action Report | **A3 mendatar, satu halaman** | Tujuh section CPAR dalam tiga kolom, beserta fishbone, 5-Why, tabel action plan, dan dua blok persetujuan |
| CAPA Implementation Monitoring | A4 tegak | Periode pemantauan dan penilaian efektivitas |
| A3 Improvement Report | A4 tegak | Lima blok A3 berdampingan |

Ukuran kertas ditentukan `@page size` di CSS, **bukan** argumen `format` Puppeteer: `renderPdf`
memakai `preferCSSPageSize: true`, sehingga CSS-lah yang menang. Pasangan `@page` dan lebar
`.sheet` dipegang satu tempat — prop `size` pada komponen `Sheet` — karena bila keduanya berbeda,
pratinjau terlihat benar sementara PDF-nya terpotong, dan itu baru ketahuan setelah dicetak.

CPAR memakai A3 mendatar sejak lembarnya memuat fishbone, tabel 5-Why, dan tabel action plan:
dipadatkan ke A4 semuanya terbaca terlalu kecil, padahal lembar inilah yang ditempel saat review.
Lebar A3 dipakai sebagai **tiga kolom**, bukan satu baris selebar 400mm — baris sepanjang itu
menyulitkan mata kembali ke awal baris berikutnya.

CPAR juga harus **muat satu halaman**: lembar yang terbagi dua tidak dapat ditempel
berdampingan, dan yang paling sering dibandingkan — root cause dengan countermeasure-nya —
justru yang terpisah. Yang membuatnya muat, berurutan dari yang paling besar pengaruhnya:

- **membuang pengulangan.** Type of claim, part name, internal part no., customer, dan
  non-conformance detail dulu tercetak dua kali — di kepala lembar dan di section 1 Problem
  Description. Kelimanya kini hanya di section 1, dan satu baris selebar lembar itu yang
  paling menentukan;
- **`column-fill: balance`.** Dengan `auto`, wadah multikolom memakai seluruh sisa tinggi
  halaman walau isinya pendek, sehingga blok tanda tangan **selalu** terdorong ke halaman
  kedua — berapa pun padatnya isi;
- pemadatan tipografi dan jarak, dipusatkan di `.sheet-a3-landscape` pada `globals.css`
  supaya lembar A4 yang memakai komponen yang sama tidak ikut berubah.

Sisa ruangnya tipis — sekitar 8mm dari 297mm pada CPAR terisi penuh — dan satu action plan yang
panjang menghabiskannya. Sebaliknya, CPAR yang isiannya sedikit berhenti di sekitar dua pertiga
halaman dan menyisakan pita kosong di bawahnya — dan lembarnya tetap selembar A3 yang ditempel di
papan, jadi ruang itu tidak menghemat apa pun.

Karena itu ada **penyesuaian otomatis**: `fitSheetToPage()` di `lib/sheet-fit.ts` mengukur lembar
lalu menyesuaikan isinya sampai **memenuhi** satu halaman — mengecilkan yang meluap, membesarkan
yang longgar. Keduanya pertanyaan yang sama, "faktor terbesar yang isinya masih muat satu
halaman", jadi tidak ada cabang terpisah: percobaan pertama selalu pada 100%, dan bagi dua yang
sama menuruni rentang bila lembarnya meluap dan menaikinya bila masih longgar.

**Penyesuaian itu berjalan di halaman cetaknya, bukan di sisi server.** Dulu sebaliknya — hanya
`renderPdf()` yang menyesuaikan lembar — dan akibatnya CPAR yang dicetak lewat tombol **Print
CPAR** keluar dua halaman: tombol itu membuka dialog cetak peramban, yang tidak pernah melewati
`renderPdf()`. Satu lembar, dua jalur cetak, dua hasil, dan yang dipakai sehari-hari justru jalur
yang tidak disesuaikan. Gejalanya menyesatkan karena ukuran kertasnya benar: PDF-nya tetap
420×297mm, hanya isinya yang meluap ke halaman kedua.

Sekarang `AutoPrint` menjalankan penyesuaian itu pada setiap pembukaan halaman cetak, dan
`renderPdf()` hanya **menunggu** hasilnya. `Sheet` menandai lembar yang wajib satu halaman dengan
`data-one-page`, dan menulis faktornya ke `data-fit` setelah selesai — satu penanda yang dibaca
kedua jalur, sehingga keduanya tidak mungkin berbeda pendapat tentang lembar mana yang
disesuaikan. Bila skrip halaman tidak pernah selesai, `renderPdf()` menunggu 15 detik lalu
mencetak apa adanya: PDF dua halaman masih lebih baik daripada approve klaim yang gagal karena
dokumennya tidak terbentuk.

Tiga keputusan di dalamnya:

- **`zoom`, bukan `transform: scale()`.** Zoom ikut mengalirkan ulang tata letak, jadi teks yang
  menyusut memakai barisnya lebih penuh dan tingginya turun lebih banyak daripada sekadar
  diperkecil. `transform` hanya menggambar ulang kotak yang ukurannya tetap;
- **dipasang pada pembungkus isi, bukan pada `.sheet`.** Dengan begitu yang berubah hanya isinya;
  padding lembar tetap 5mm atas–bawah dan 7mm kiri–kanan. Padding itulah margin cetaknya, dan
  sebagian besar printer kantor tidak dapat mencetak lebih dekat dari itu ke tepi kertas;
- **dicari lewat bagi dua, bukan sekali hitung.** Karena zoom mengalirkan ulang teks, tinggi tidak
  berbanding lurus dengan faktornya — sekali hitung meleset. Yang dicari pun faktor *terbesar*
  yang masih muat, bukan yang pertama kebetulan muat: menyusut berlebihan menyisakan lembar
  setengah kosong dengan huruf lebih kecil daripada seharusnya. Tujuh kali bagi dua, seluruhnya
  perhitungan tata letak di dalam peramban — tidak ada pencetakan ulang.

Batas bawahnya **65%** (huruf 7,5pt menjadi sekitar 4,9pt). Di bawah itu lembar memang muat satu
halaman tetapi tidak lagi terbaca dari jarak papan, yang justru alasan ia dicetak A3 — lebih baik
dua halaman yang terbaca. Bila batas itu tercapai dan isinya masih meluap, lembar dicetak apa
adanya dan sebuah peringatan masuk log server.

Batas atasnya **145%** (7,5pt menjadi sekitar 10,9pt). Tanpa batas, CPAR yang hampir seluruh
sectionnya berisi "—" akan dibesarkan sampai hurufnya janggal, dan dua lembar yang ditempel
berdampingan akan terlihat berasal dari dokumen yang berbeda.

Terukur pada CPAR tiruan yang isinya dilipatgandakan: dua kali lipat muat pada 80%, tiga kali
lipat pada 70%, dan empat kali lipat — 20 baris permanent countermeasure, 16 faktor root cause —
menembus batas bawah. Ke arah sebaliknya, tiruan CPAR siklus 1 dengan satu baris per action plan
dan tanpa riwayat verifikasi naik ke 132%, dan CPAR tertutup beserta tabel riwayatnya ke 113%.

`pnpm pdf:check` ikut memeriksa jumlah halaman supaya lembar yang meluap tidak lolos diam-diam.
Keterisian vertikalnya sendiri tidak ikut diperiksa di sana — itu sifat tampilan, dan dibuktikan
dengan melihat hasil cetaknya.

```bash
pnpm pdf:check --claim <claimId>              # ukuran kertas + jumlah halaman kelima dokumen
pnpm pdf:check --claim <claimId> --out ./pdf  # sekalian simpan berkasnya
```

Perlu dua hal sekaligus: Chromium, dan **portal yang sedang berjalan** di `APP_URL`. Skrip
ini mengunjungi halaman cetaknya lewat HTTP, jadi `pnpm boot` harus hidup di sesi lain. Bila
lupa, gejalanya menyesatkan: kelima dokumen gagal dengan `ERR_CONNECTION_REFUSED`, seolah
Chromium-nya yang bermasalah padahal ia justru berhasil dinyalakan.

Di Termux keduanya tersedia. Chromium dipasang lewat `pkg install x11-repo && pkg install
chromium` dan portal menemukannya sendiri — `PUPPETEER_EXECUTABLE_PATH` tidak perlu diisi.
Kelima dokumen sudah terbukti lolos di ponsel, bukan hanya di server Linux.

Lembar Bad News meniru formulir terkendali NID apa adanya: urutan baris Section A, pembagian
Section B standard–actual, pita peringatan berbahasa Indonesia yang sudah tercetak di sana, sampai
ejaan "PROBLEM HYSTORY" — itu teks pada dokumen terkendali, dan memperbaikinya justru membuat
lembar portal berbeda dari master yang dipegang auditor.

**Section C — Socialization** adalah grid paraf: tiga grup kerja (A, B, C) masing-masing berkolom
GROUP / DEPT / OPERATOR / PARAF, ditambah blok OTHERS untuk *Related Section Process Control*.
Barisnya sengaja dicetak kosong — lembar ini diedarkan ke lantai produksi dan diparaf operator
dengan tangan, persis seperti formulir aslinya.

Kolom PREPARED dan APPROVED diisi portal beserta waktu persetujuan digitalnya. CHECKED,
ACKNOWLEDGED (QC / PPIC / PRODUCTION), dan RESPONSIBLE dibiarkan kosong: portal tidak mengetahui
siapa yang memaraf di lapangan, dan mengisinya dengan tebakan akan membuat lembar itu berbohong.

Dokumen dicetak ulang setelah klaim disetujui supaya blok tanda tangan memuat nama dan waktu
persetujuan QA Dept. Head. Versi lama tidak ditimpa — nomor versinya naik, dan setiap PDF
menyimpan snapshot data klaim saat dicetak.

Halaman cetak dibuka Puppeteer memakai token bertanda tangan berumur dua menit yang terikat satu
dokumen dan satu klaim, karena Puppeteer tidak membawa cookie sesi. Manusia membukanya dengan
sesi biasa lewat `?preview=1`.

Email keluar hanya lewat `lib/mailer.ts`, tercatat di tabel `Notification`, dan dikirim **setelah**
transaksi perpindahan status commit — SMTP yang mati tidak membatalkan perubahan status, dan
transaksi yang gagal tidak menyisakan email yang terlanjur keluar. Log pengirimannya ada di
`/notifications` untuk QA Dept. Head dan Administrator.

## Action button

Alur berpindah tahap lewat tombol yang muncul kondisional menurut status × role, bukan menu tetap.
Tombol yang terlihat selalu merupakan turunan `availableTransitions()` dan matriks izin — bukan
daftar yang ditulis ulang di tiap halaman.

| Tombol | Muncul saat | Untuk |
|---|---|---|
| Submit claim information | `DRAFT`, `REVISION_REQUESTED` | semua QA |
| Review claim information | `PENDING_QA_HEAD_REVIEW` | QA Dept. Head |
| **Action Button A** — Claim follow up / Ignore claim | `PUBLISHED` | QA, QA Dept. Head |
| **Action Button B** — CPAR form | `CPAR_ISSUED` dan sesudahnya | semua yang boleh melihat klaim |

Kedua jalur Action Button A saling menutup: begitu CPAR terbit klaim tidak bisa lagi di-ignore, dan
sebaliknya. Yang menjamin itu state machine di server, bukan tombol yang disembunyikan.

Tenggat pengisian CPAR bawaannya tiga hari kerja dan selalu dinormalkan ke pukul 17:00 WIB —
`<input type="date">` hanya mengirim tanggal, sehingga tanpa normalisasi tenggat akan terhitung
lewat sejak pukul 07:00 pagi hari H.

## Akun demo

Semua akun hasil seed memakai kata sandi **`Nifco#2026`**.

| Email | Nama | Role | Dept |
|---|---|---|---|
| `rina.kusuma@nifco.co.id` | Rina Kusuma | QA Dept. Head + QA Staff | QA |
| `dimas.prayoga@nifco.co.id` | Dimas Prayoga | QA Staff | QA |
| `sari.wulandari@nifco.co.id` | Sari Wulandari | QA Staff | QA |
| `bambang.setiawan@nifco.co.id` | Bambang Setiawan | User Dept. Head + User Dept. | PRD |
| `yusuf.ramadhan@nifco.co.id` | Yusuf Ramadhan | User Department | PRD |
| `anita.rahmawati@nifco.co.id` | Anita Rahmawati | User Dept. Head + User Dept. | ENG |
| `hendra.gunawan@nifco.co.id` | Hendra Gunawan | User Department | ENG |
| `lestari.ningsih@nifco.co.id` | Lestari Ningsih | User Dept. Head + User Dept. | PPIC |
| `agus.salim@nifco.co.id` | Agus Salim | User Department | MTC |
| `toshiro.tanaka@nifco.co.id` | Toshiro Tanaka | Factory Manager | — |
| `kenji.yamamoto@nifco.co.id` | Kenji Yamamoto | President Director | — |
| `fajar.nugroho@nifco.co.id` | Fajar Nugroho | Administrator | — |

Beberapa akun sengaja rangkap jabatan (§3), karena di lapangan hal itu lumrah.

Seed juga membuat 3 klaim contoh pada status berbeda — `DRAFT`, `PENDING_QA_HEAD_REVIEW`, dan
`CPAR_IN_PROGRESS` (CPAR bertipe CFT: Production sebagai Main Responsible Department, Engineering
sebagai anggota).
Masuk sebagai Yusuf (PRD) dan Agus (MTC) menghasilkan daftar klaim yang berbeda — itulah aturan
visibilitas §3 yang bekerja.

### Catatan paket email

`@react-email/components` ditandai npm sebagai *no longer supported* pada seluruh versinya, jadi
yang dipakai hanya `@react-email/render` — perender React Email yang masih didukung. Primitif
email (shell, tabel ringkasan, tombol) ditulis sendiri di `src/emails/primitives.tsx` memakai
tabel dan atribut lawas, karena klien email korporat tidak dapat diandalkan untuk flexbox.

### Menguji email dari ponsel Android

Ada dua pertanyaan berbeda, dan setelannya tidak sama.

**"Apakah emailnya benar?"** — isi, tautan, dan ke-15 tampilannya. Jawabannya tidak perlu
relay sungguhan:

```bash
pnpm mail:sink                          # terminal 1 · SMTP :1025 + penampil :1080
pnpm mail:test --to apa@pun.test        # terminal 2 · satu contoh tiap template
```

Ke-15 email mendarat di penampil. Buka alamat LAN yang tercetak saat `mail:sink` start dari
peramban ponsel; ada pengubah lebar 360/414px untuk melihat tata letaknya pada ukuran ponsel,
beserta versi teks, sumber `.eml`, dan lampirannya.

**"Apakah tampilannya benar di aplikasi Gmail Android?"** — ini hanya terjawab di kotak masuk
Gmail sungguhan, karena yang diuji justru mesin render Gmail: ia membuang sebagian CSS,
memaksa mode gelap, dan memotong email di atas 102KB. Arahkan SMTP ke relay:

```bash
SMTP_HOST=smtp.gmail.com                # App Password, bukan sandi akun
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=anda@gmail.com
SMTP_PASSWORD=xxxxxxxxxxxxxxxx
MAIL_FROM="NCC Portal <anda@gmail.com>"
```

```bash
pnpm mail:test --to anda+ncc@gmail.com --yes
```

`--yes` wajib begitu `SMTP_HOST` bukan loopback: satu perintah mengirim 15 email sungguhan,
dan alamat seed portal ini berakhiran `@nifco.co.id` yang bisa jadi domain aktif. Ganti dulu
alamat akun demo lewat **Data acuan → Pengguna** menjadi alias `anda+qa@gmail.com`,
`anda+prod@gmail.com`, dan seterusnya — Gmail mengantar semuanya ke satu kotak masuk, tetapi
header `To:` tetap berbeda sehingga terlihat peran mana yang dinotifikasi.

> **`APP_URL` wajib dapat dijangkau ponsel.** Tombol di dalam email menunjuk ke sana. Bila
> portal berjalan di laptop, isi `APP_URL` dengan IP LAN laptop dan **kosongkan `AUTH_URL`**;
> bila portal berjalan di ponsel lewat Termux, `http://localhost:3000` justru benar.
> `pnpm checkup` memeriksa keduanya.

Yang tidak diuji `mail:test`: **siapa** penerimanya dan **kapan** emailnya dipicu. Itu logika
`src/server/claim-notifications.ts`, dan hanya terbukti dengan menjalankan alur klaim sungguhan
lalu membandingkannya dengan halaman `/notifications`.

### Lebar email di ponsel

```bash
pnpm mail:width                    # ke-15 template, 320/360/414/800px
pnpm mail:width --shots .shots     # simpan tangkapan layar 360px
```

Kartu email bersifat cair (`width:100%`) dengan batas 600px pada div pembungkus, bukan tabel
selebar 600px. Perbedaannya tidak kelihatan di desktop dan menentukan segalanya di ponsel:
versi lama memakai `width="600"` dengan `max-width:100%`, dan `max-width` itu tidak pernah
bekerja karena sel induknya ikut melebar mengikuti isinya — 100% selalu berarti 600px. Di layar
360px email menjadi 624px, lalu klien ponsel memperkecil seluruh email agar muat. Gejalanya
bukan pesan galat, melainkan huruf yang mengecil.

Outlook pada Windows memakai mesin Word, yang mengabaikan `max-width` sepenuhnya. Penyeimbangnya
adalah *ghost table* 600px di dalam `<!--[if mso]>`, dipasang pada HTML jadi oleh
`withOutlookGhostTable()` karena React tidak dapat menghasilkan simpul komentar. Keberadaannya
dijaga `tests/unit/email-shell.test.ts`; lebarnya sendiri hanya dapat dibuktikan dengan mengukur,
dan itulah tugas `pnpm mail:width`.

## Kontrol akses

RBAC ditegakkan di tiga lapis, dengan `src/lib/permissions.ts` sebagai sumber kebenaran tunggal:

1. **`src/middleware.ts`** — penjaga route per prefix (mis. `/master` hanya ADMIN). Tidak menyentuh
   database; role dibaca dari JWT, sehingga aman berjalan di edge runtime.
2. **Server action** — `assertCan(actor, action, claim)` melempar `ForbiddenError` (403) sebelum
   perubahan apa pun terjadi. Ini yang benar-benar mengamankan sistem.
3. **UI** — tombol yang tidak relevan disembunyikan. Ini kenyamanan, bukan pengaman.

Matriks `ACTION × ROLE × STATUS` selengkapnya ada di
[`src/lib/permissions.ts`](./src/lib/permissions.ts) — kode itu sendiri sumber
kebenarannya, bukan salinan di dokumen. Salinan yang pernah ada di `PLAN.md` sudah
menyimpang (23 aksi di sana, 28 di kode), dan itulah sebabnya tidak ada salinan kedua.

### QA adalah satu regu, bukan sekumpulan pemilik berkas

`claim.update`, `claim.amend`, dan `claim.submit` berlaku `ALL` bagi role QA: siapa pun di QA
dapat menyunting dan mengirim klaim yang dicatat rekannya. Yang menuntut ini keadaan
sehari-hari — klaim masuk saat pencatatnya libur, bertukar shift, atau sedang di lapangan — dan
dengan hak berbasis pemilik klaim itu terhenti sampai orangnya kembali. Seluruh aksi CPAR
(`cpar.section.fill`, `cpar.submitFinal`, `monitoring.*`) memang sudah `ALL` sejak awal; yang
tertinggal hanya sisi klaimnya.

Pertanggungjawabannya tidak hilang, hanya tidak lagi bersandar pada kepemilikan:

- tiap penyuntingan klaim yang sudah terbit menulis audit log beserta nama pelakunya;
- pencatat aslinya tetap tercantum sebagai pembuat pada lembar cetaknya.

**`claim.discard` sengaja tetap `OWNER`.** Membuang draft orang lain bukan menyunting, dan draft
yang belum dikirim tidak menghalangi siapa pun — jadi tidak ada keadaan yang mendesak untuk
membuangnya atas nama orang lain. Uji E2E `QA lain boleh menyunting klaim rekannya, tetapi tidak
membuang draftnya` menjaga kedua sifat itu sekaligus.

### Menyunting klaim: dua hak, bukan satu

| Aksi | Status | Perilaku |
|---|---|---|
| `claim.update` | `DRAFT`, `REVISION_REQUESTED` | Auto-save tiap 30 detik, **tanpa** audit log (asumsi A-17) |
| `claim.amend` | semua status setelah terbit **kecuali** `CPAR_UNDER_VERIFICATION` dan `IGNORED` | Simpan manual, audit log per field, dokumen dicetak ulang |

Keduanya dipisah karena peristiwanya berbeda. Draft belum menjadi apa pun bagi siapa pun;
mencatat tiap auto-save hanya akan menenggelamkan timeline klaim. Klaim yang sudah terbit
dibaca dan dikerjakan departemen lain, jadi tiap perubahannya dicatat beserta **nilai lamanya** —
pertanyaan auditor selalu "sebelumnya tertulis apa", dan tanpa itu jawabannya sudah tertimpa.

Penyuntingan terbuka sampai klaim ditutup — termasuk sesudah CPAR disetujui dan sesudah
pemantauan berjalan. Yang menuntutnya kenyataan di lapangan: koreksi atas Claim Information
(nomor lot salah ketik, jumlah NG yang direvisi pelanggan, tanggal kejadian yang baru
terkonfirmasi) sering baru datang setelah CPAR disetujui. Sebelumnya satu-satunya jalan adalah
memutar ulang seluruh rantai verifikasi lewat REVISE — dan memaksa empat orang menandatangani
ulang demi satu nomor lot membuat orang memilih membiarkan datanya salah.

Yang dulu dijaga oleh larangan itu sekarang dijaga oleh **jejaknya**, bukan oleh penolakan:
audit log mencatat nilai lamanya, dan dokumen dicetak ulang dengan versi naik sementara versi
lama tetap tersimpan — jadi lembar yang ditandatangani tetap ada sebagai dirinya sendiri.

**`CPAR_UNDER_VERIFICATION` tetap tertutup**, dan itu bukan sisa aturan lama. Pada status itu
empat verifier memutuskan **secara bersamaan** atas isi yang terpampang; mengubahnya di tengah
jalan membuat sebagian memutuskan atas dokumen yang berbeda dari sebagian lainnya. Audit log dan
versi dokumen tidak dapat memperbaiki keputusan yang telanjur diambil atas teks yang keliru.
Jendelanya pendek, dan jalurnya REVISE.

**CPAR tidak perlu disalin ulang.** Section 1 CPAR membaca klaimnya langsung
(`server/cpar-problem.ts`), jadi perbaikan pada Claim Information langsung terbaca di sana.
Yang tidak ikut berubah sendiri adalah PDF, karena ia snapshot — karena itu `claim.amend`
mencetak ulang Bad News, Quick Information, dan CPAR dengan nomor versi naik, dan versi lamanya
tetap tersimpan.

Yang ditulis hanya field yang benar-benar berubah. Formulir mengirim seluruh isian tiap kali
disimpan, jadi tanpa perbandingan per field audit log akan mencatat tiga puluh "perubahan" untuk
satu kata yang disunting — dan kolom tanggal akan ternormalkan jamnya tanpa ada yang meminta.

### Mencetak lembar

Tombol **Print Bad News Information** dan **Print Quick Information** di halaman klaim,
**Print CPAR** di halaman CPAR, serta **Print CAPA Monitoring** di halaman monitoring, menautkan
ke halaman cetaknya (`/print/<doc>/<id>?autoprint=1`), bukan memanggil pembuat PDF di server.
Halaman itu dirender peramban yang sedang dipakai, jadi tidak perlu Chromium di server — yang
menolong justru ketika Chromium sengaja tidak dipasang — dan hasilnya keluar seketika. `authorizePrint` menerima sesi pengguna,
sehingga tautannya tidak memerlukan token. Draft tidak ditawari: isinya baru lengkap setelah
submit. Tombol Print CPAR mengikuti izin `cpar.print`, jadi ia baru muncul sejak CPAR terbit;
selama belum disetujui seluruh verifier lembarnya keluar berwatermark DRAFT — itu ditentukan
halaman cetaknya, bukan tombolnya.

Tombol Print CAPA Monitoring memakai izinnya sendiri, `monitoring.print`, yang statusnya lebih
sempit: hanya `CAPA_MONITORING` dan `VERIFIED_CLOSED`. Lembar itu mencetak periode **siklus
berjalan**, jadi di `CPAR_APPROVED` — sebelum pemantauan dibuka — dan di `CPAR_REVISION` sesudah
Not Effective, siklusnya belum punya periode sama sekali dan tombolnya hanya akan menghasilkan
lembar dengan tabel kosong. Selama klaimnya belum ditutup, lembarnya pun berwatermark DRAFT.

### Periode grafik dashboard

Kedua grafik — Klaim per bulan dan Pareto non-conformance detail — mengikuti satu pemilih
periode bulan/tahun. Periodenya hidup di URL (`/dashboard?from=2026-01&to=2026-06`), bukan di
state komponen: halaman dashboard adalah server component yang menghitung angkanya di basis
data, jadi periode memang harus sampai ke server; tautannya dapat dikirim ke orang lain dan
menampilkan periode yang sama; dan tombol kembali peramban mengembalikan periode sebelumnya
tanpa kode tambahan.

Kartu angka di atasnya sengaja **tidak** ikut berubah. Keempatnya menjawab pertanyaan tentang
keadaan sekarang — berapa yang menunggu Anda, berapa yang lewat tenggat — dan angka itu tidak
punya arti bila disaring ke periode yang sudah lewat.

`resolvePeriod()` membersihkan nilai dari URL sebelum dipakai, karena ia bisa diketik tangan atau
tertinggal dari tautan lama:

| Masukan | Hasil |
|---|---|
| kosong atau bukan `YYYY-MM` | bawaan: dua belas bulan terakhir |
| rentang terbalik | ditukar — maksud penggunanya jelas |
| lebih panjang dari 36 bulan | dipotong dari ujung awal, bulan terakhir tetap terlihat |

Batas querynya memakai awal bulan **kalender Jakarta**, bukan tengah malam UTC: 1 Januari 00.00
WIB adalah 31 Desember 17.00 UTC, jadi batas UTC akan membuang klaim yang masuk pada tujuh jam
pertama setiap bulan.

Pemilihnya dipakai bersama oleh Dashboard dan Claim Analytics, dan tujuannya dibaca dari
`usePathname()` — bukan dituliskan sebagai `/dashboard`, dan bukan pula dioper sebagai prop
yang dapat lupa diisi. Jalur yang tertulis mati pernah melempar orang dari Claim Analytics ke
Dashboard begitu mereka mengganti bulan, beserta periode yang baru saja mereka pilih.

#### Sumbu X pada periode panjang

Satu label per bulan hanya muat selama kolomnya masih selebar tulisannya. Pada rentang dua
atau tiga tahun kolomnya menyempit sampai di bawah 20px sementara "Agu" tetap selebar aslinya,
sehingga deret labelnya menjadi lebih lebar daripada grafiknya sendiri: ia meluber keluar kartu
dan — yang lebih berbahaya — berhenti sejajar dengan batang yang dinamainya, sehingga jumlah
bulan November terbaca pada kolom bulan Juli.

`axisStep()` menjarangkan labelnya, dan jaraknya dikunci ke bulan yang bermakna supaya sumbunya
tetap terbaca sebagai kalender:

| Jumlah kolom | Label | Contoh |
|---|---|---|
| ≤ 12 | tiap bulan | Jan Feb Mar … |
| ≤ 16 | tiap dua bulan | Jan Mar Mei … |
| ≤ 24 | tiap kuartal | Jan Apr Jul Okt |
| ≤ 36 | tiap setengah tahun | Jan Jul |

Januari kelipatan berapa pun langkahnya, jadi awal tahun tidak pernah hilang. Tahunnya sendiri
ditulis di baris kedua, satu label per tahun di tengah bentangannya — "Jan 2026" dua kali lebih
lebar daripada kolomnya dan akan menabrak tetangganya, sedangkan satu label per tahun tidak
punya tetangga untuk ditabrak. Pergantian tahun juga ditandai garis tegak tipis di dalam bidang
grafiknya, supaya dua tahun terbaca sebagai dua bentangan.

Tiap kolom tetap digambar sebagai selnya sendiri meski tanpa label, dan selnya `min-w-0`:
itulah dua hal yang menjaga label tepat di atas kolomnya sekaligus membuat label yang
kepanjangan meluber di atas tetangganya alih-alih mendorong seluruh deret melebihi grafiknya.
Uji E2E `sumbu grafik bulanan tetap di dalam kartunya pada periode tiga tahun` mengukur
ketiganya di peramban — luberan, tumpang tindih, dan selisih titik tengah label terhadap
kolomnya — karena yang rusak adalah tata letak, dan tata letak baru ada setelah teksnya
benar-benar dirender.

## Ketepatan waktu penutupan di dasbor CPAR

Pada dasbor dan detail CPAR, klaim berstatus `VERIFIED_CLOSED` ditampilkan sebagai salah satu
dari dua:

| Badge | Syarat |
|---|---|
| **Closed under due date** | tanggal tutup ≤ tanggal tenggat CPAR |
| **Closed overdue date** | tanggal tutup > tanggal tenggat CPAR |

Ini **diturunkan**, bukan dua nilai `ClaimStatus` baru. Keadaannya memang satu — `VERIFIED_CLOSED`
adalah status akhir; tepat waktu atau terlambat bukan keadaan yang berbeda melainkan sifat dari
penutupan itu. Dua nilai enum akan merembet ke tabel transisi, matriks izin, lembar cetak, dan
setiap `Record<ClaimStatus, …>`. Yang diturunkan juga tidak bisa melenceng: keduanya dihitung
ulang dari `closedAt` dan `dueDate` setiap kali dibaca, sedangkan nilai enum kedua dapat berkata
"tepat waktu" padahal tenggatnya kemudian disunting.

Perbandingannya memakai **tanggal kalender Jakarta**, bukan titik waktu. `dueDate` disimpan pada
akhir jam kerja (17.00 WIB), jadi perbandingan antar-instant akan menyebut klaim yang ditutup
pukul 19.00 pada hari tenggatnya sebagai terlambat — padahal tanggalnya sama.

Berlaku di keempat tempat yang menampilkannya: daftar dan detail Claims, daftar dan detail CPAR.

Penyaring status di dasbor tetap bekerja pada enum, jadi "Verified closed" masih muncul sebagai
pilihan filter — ia menyaring kedua-duanya.

## Peringatan tenggat di tabel

Baris pada daftar Claims dan daftar CPAR mencetak tanggal tenggat beserta chip peringatan:

| Chip | Syarat | Warna |
|---|---|---|
| `H-2`, `H-1` | tenggat kurang dari `DUE_SOON_DAYS` hari lagi | kuning |
| `jatuh tempo hari ini` | tenggatnya hari ini | merah |
| `lewat N hari` | sudah melewati tenggat | merah |

Satu aturan, `src/lib/due-date.ts`, dipakai kedua tabel. Kalau masing-masing menghitungnya
sendiri, dua tabel yang menampilkan tenggat yang sama pada akhirnya akan menyebutnya berbeda —
dan yang satu akan diam-diam berhenti memperingatkan.

Tidak ada chip pada tiga keadaan, dan ketiganya disengaja:

- **tidak ada tenggatnya.** Tenggat klaim adalah tenggat CPAR-nya; klaim yang CPAR-nya belum
  terbit memang belum punya;
- **pekerjaannya sudah selesai** — CPAR sudah dikirim. Tenggat yang sudah dipenuhi tidak boleh
  terus berteriak merah di daftar; yang menarik setelah itu adalah ketepatan waktunya, dan itu
  sudah dijawab badge **Closed under/overdue due date**;
- **masih jauh.** Baris yang semuanya berwarna sama saja tidak memberi tahu apa pun — peringatan
  hanya berarti kalau ia jarang.

Perbandingannya per **tanggal kalender Jakarta**, sama seperti ketepatan waktu penutupan: CPAR
yang masih dikerjakan pukul 19.00 pada hari tenggatnya belum "lewat", karena harinya belum
berganti bagi orang yang mengerjakannya.

### Dua blok persetujuan pada lembar CPAR

Lembar CPAR memuat dua blok yang sengaja dipisah, dicetak **berdampingan** di kaki lembar:

| Blok | Isi | Kolom |
|---|---|---|
| **Persetujuan internal** | nama, jabatan, dan waktu dari rantai verifikasi — sudah tercatat portal | QA Dept. Head, User Dept. Head, Factory Manager, President Director |
| **Customer approval** | kosong, untuk diparaf tangan di pihak pelanggan | Received by, Checked by, Approved by |

Dipisah, bukan disatukan sebagai tiga kolom tambahan di baris yang sama, dan itu bukan soal tata
letak. Baris atas adalah **fakta yang sudah terjadi**; baris bawah adalah **ruang isian**.
Menyatukannya membuat satu baris yang separuhnya catatan dan separuhnya formulir — dan catatan
"sah tanpa tanda tangan basah" di antaranya lalu terbaca seolah berlaku bagi kolom yang justru
meminta tanda tangan basah.

Kolom pelanggan dicetak kosong sepenuhnya. Portal tidak mengetahui siapa yang akan
menandatangani di sana, dan menebaknya akan membuat lembar berbohong.

Lebar keduanya 4:3 mengikuti jumlah kolomnya, sehingga ketujuh kotak tanda tangan sama lebar dan
terbaca sebagai satu deretan. Keduanya diberi judul satu baris — "Internal approval" dan
"Customer approval" — supaya tabelnya sejajar; tanpa judul di blok internal, tabelnya naik satu
baris dan kotaknya tidak lagi segaris dengan kotak di sebelahnya.

## Section yang dicabut, bukan dihapus

**Effectiveness plan tidak lagi diisi di CPAR.** Efektivitas perbaikan dinilai di Modul 4
(Monitoring), setelah CPAR disetujui dan periode pemantauannya berjalan — bukan dijanjikan pada
lembar yang sama sebelum perbaikannya dikerjakan. Satu hal yang ditulis di dua tempat akan berbeda
di salah satunya, dan yang dipercaya auditor adalah yang punya buktinya.

Nilai enum `EFFECTIVENESS_PLAN` **tetap ada** di skema dan barisnya tetap tersimpan. CPAR yang
sudah disetujui dan dicetak memuat isian itu; menghapusnya berarti mengubah isi dokumen yang sudah
ditandatangani orang — dan membuang satu nilai enum berarti `ALTER TABLE` atas seluruh tabel
yang memakainya. Yang berubah tiga hal, lewat `RETIRED_SECTIONS` di `lib/cpar.ts`:

| Berubah | Caranya |
| --- | --- |
| Tidak dirender | keluar dari `SECTION_ORDER`, jadi hilang dari form, dari lembar cetak, dan dari penomoran section |
| Tidak dapat diisi | `CPAR_SECTION_OWNERS` dikosongkan, sehingga `canFillSection` menolak **semua** orang — server action yang dipanggil langsung pun berhenti di `assertCanFillSection` |
| Tidak menahan submit | dikecualikan `missingRequiredSections()`; barisnya di CPAR lama masih `isRequired` dan kosong, dan menghitungnya akan menahan submit atas tuntutan yang tidak ada lagi tempat mengisinya |

Yang dikecualikan hanya section yang terdaftar dicabut. Section yang **tidak** terdaftar di
`SECTION_ORDER` tetap dihitung kurang, supaya penambahan section baru di skema tidak diam-diam
lolos dari pemeriksaan kelengkapan.

## Syarat submit CPAR final

CPAR tidak dapat dikirim ke rantai verifikasi selama masih ada yang kurang, dan "kurang" berarti
**dua hal sekaligus**:

1. **Section wajib yang kosong** — `missingRequiredSections()`;
2. **Evidence yang belum dilampirkan** — `missingEvidenceLabels()`. Satu kotak evidence untuk tiap
   dokumen pada Initial Document Request, dan satu untuk tiap baris Permanent countermeasure serta
   Standardization & horizontal deployment.

Terpenuhi atau belum ditentukan **dari ada tidaknya berkas**, bukan dari centang terpisah: keadaan
"sudah ditandai selesai tetapi berkasnya tidak ada" tidak mungkin terjadi kalau tidak ada yang bisa
dicentang. Baris yang tanggal implementasinya belum tiba tetap dihitung — yang belum dapat
dibuktikan belum dapat diverifikasi.

**Other Supporting Evidence tidak termasuk.** Berkas pendukung di luar yang diminta CPAR — foto,
hasil pengukuran, korespondensi — dilampirkan di bagiannya sendiri dengan nama yang ditentukan
pengunggahnya (`Attachment.caption`), dan bagian itu sengaja tidak masuk `loadCparEvidenceSlots()`.
Yang wajib dibuktikan punya daftar yang jelas apa saja isinya; berkas tambahan tidak, dan syarat
yang tak dapat disebutkan isinya adalah syarat yang tak pernah selesai. Entity type-nya tetap
`"Cpar"`, ember yang dulu dipakai daftar evidence umum, sehingga berkas lama dari daftar itu tampil
di bagian yang sama alih-alih di kartu "evidence lama" terpisah.

Keduanya diperiksa **bersama** lalu dilaporkan dalam satu daftar, bukan berurutan. Melaporkannya
satu per satu membuat orang mengisi section, menekan submit lagi, dan baru saat itu mengetahui ada
sepuluh evidence yang juga kurang.

Pemeriksaannya ada di `submitCparFinal` — server action yang dapat dipanggil langsung, jadi
menyembunyikan tombolnya saja tidak cukup. Tombolnya sendiri sengaja **tidak** dinonaktifkan:
tombol mati tidak memberi tahu apa yang kurang, sedangkan menekannya memunculkan daftarnya.

Definisi "apa saja yang dianggap evidence" hidup di satu tempat, `server/evidence-requests.ts`,
dipakai bersama oleh tabel evidence pending di dasbor dan oleh gerbang ini — supaya menambah satu
sumber evidence tidak pernah mengubah hanya separuh portal.

## Berkas yang boleh diunggah

| Jenis | Format | Catatan |
| --- | --- | --- |
| Foto | JPEG, PNG, WebP | Diperkecil ke 1600px di peramban **dan** di server |
| Dokumen | PDF | Dibuka langsung di tab |
| Office | `.docx`, `.xlsx`, `.pptx` | Diunduh, bukan dibuka di tab |

**Batas 25 MB per berkas**, satu angka di `UPLOAD_LIMITS.maxBytes` (`lib/uploads.ts`) yang
sekaligus menurunkan `serverActions.bodySizeLimit` di `next.config.ts`. Keduanya harus berasal
dari satu sumber: kalau batas badan Next lebih kecil, unggahan ditolak HTTP 413 **sebelum** kode
aplikasi berjalan, dan pesan ramah dari validator tidak pernah sempat tampil.

Yang **tidak** diterima, dan sebabnya:

- **Video** — unggahan melewati Server Action, yang menyangga seluruh badan permintaan di memori.
  Di Termux, lonjakan itulah yang membuat Android menghentikan prosesnya. Simpan video di
  penyimpanan perusahaan, lalu catat tautannya.
- **Format Office biner lama** (`.doc`, `.xls`, `.ppt`) — tidak dapat dibedakan dari berkas biner
  lain tanpa membaca struktur OLE.
- **`.docm`, `.xlsm`** — isinya bisa memuat makro.
- **SVG dan HTML** — dapat memuat skrip, dan berkas unggahan disajikan dari origin yang sama.

### Kenapa jenis berkas tidak ditentukan dari MIME saja

`File.type` dari peramban **tidak dapat dipercaya untuk berkas Office**. Windows mengambilnya dari
registry, Android dari penyedia dokumen, dan keduanya sering mengirim `application/octet-stream` —
atau string kosong — untuk `.docx` yang sepenuhnya sah. Menolak berdasarkan MIME saja berarti
menolak berkas yang benar, dan pengunggahnya tidak punya cara memperbaikinya.

`resolveUploadType()` karena itu memutuskan bertingkat:

1. MIME dipercaya bila ia memang salah satu yang diizinkan;
2. bila peramban mengaku tidak tahu, **ekstensinya** yang dipakai — dan hanya untuk format Office,
   karena di situlah ketidaktahuan itu terjadi;
3. MIME yang jelas tetapi tidak diizinkan **tidak pernah** ditimpa ekstensi, sehingga
   `virus.exe` yang dinamai ulang `.docx` tidak lolos lewat celah ini.

Langkah 2 membuka satu celah: berkas apa pun bisa dinamai `.docx`. Karena itu `saveUpload()`
memeriksa **isinya** — ketiga format Office sebenarnya arsip ZIP, jadi berkas yang tidak berawalan
tanda tangan `PK` ditolak sebelum tersimpan. Yang diperiksa hanya tanda tangan arsipnya, bukan isi
XML-nya: itu cukup menutup celah penamaan ulang, sedangkan membongkar arsip milik orang lain di
server adalah pekerjaan yang risikonya sendiri lebih besar daripada yang dicegahnya.

`pnpm upload:check` menguji keempat jalur ini tanpa peramban — termasuk `.docx` ber-MIME
`octet-stream` yang harus diterima, dan berkas bukan Office bernama `.docx` yang harus ditolak.

### Foto part tetap gambar saja

`ACCEPT_IMAGES` dipakai khusus di panel foto part; `ACCEPT_EVIDENCE` di semua titik evidence.
Pemisahan ini bukan kosmetik: foto standard/actual ikut tercetak ke lembar Bad News dan CPAR
sebagai gambar, dan `.docx` di sana akan menjadi kotak kosong pada PDF yang dikirim ke pelanggan.

Nilai `accept` memuat MIME **dan** ekstensi sekaligus, karena pemilih berkas Windows mencocokkan
ekstensi sedangkan Android mencocokkan MIME — menulis salah satunya saja membuat berkas Office
tampak kelabu dan tidak dapat dipilih di salah satu dari keduanya.

## Claim Analytics

Menu tersendiri berisi tujuh grafik, seluruhnya pada **satu periode yang sama**:

| Grafik | Sumber | Komponen |
| --- | --- | --- |
| Jenis klaim | `Claim.type` | `BreakdownBars` |
| Klaim per bulan | `Claim.createdAt` | `MonthlyColumns` |
| Jenis defek yang sering terjadi | `Claim.ncDetailId` | `ParetoBars` |
| **Lead time per tahap** | tanggal `Claim` + `Cpar` | `LeadTimeBars` |
| **Pengulangan kejadian** | `Claim.occurrence` | `BreakdownBars` |
| **Defek yang paling sering kembali** | `ncDetailId` + `occurrence ≥ kedua` | `ParetoBars` |
| Departemen penanggung jawab | `Cpar.responsibleDeptId` | `ParetoBars` |

Sebagian besar memakai ulang komponen dan perhitungan dashboard (`monthlySeries`,
`paretoRows`) — satu implementasi, beberapa tempat memakainya.

### Mengapa kartunya dipak sebagai kolom, bukan kisi

Tinggi tiap kartu ditentukan datanya: Pareto dengan empat sebab jauh lebih pendek daripada
lead time dengan tahapan dan catatannya. Pada kisi dua kolom, kedua kartu sebaris dipaksa
setinggi yang tertinggi — yang pendek berakhir dengan ratusan piksel putih kosong di bawah
isinya (terukur 94–259px pada data pengembangan), dan itu terbaca sebagai kartu yang gagal
memuat sesuatu, bukan sebagai kartu yang memang pendek.

Perataan `items-start` menghilangkan kosong **di dalam** kartunya, tetapi lubangnya hanya
pindah ke latar: barisnya tetap setinggi kartu tertinggi. Jadi halamannya memakai
`columns-1 lg:columns-2` — kolom tidak punya baris sama sekali, tiap kartu menempel pada
kartu di atasnya, dan sisa ruangnya terkumpul di satu tempat di ujung kolom terpendek.
Halamannya menjadi 175px lebih pendek pada 1330px, dan sisa di dalam tiap kartu turun dari
94–259px menjadi 1px.

`break-inside-avoid` menjaga satu kartu tidak terbelah di antara dua kolom. Urutan bacanya
menurun dulu di kolom kiri sebelum pindah ke kanan — tetap berurut 1→7, bukan teracak. Di
bawah `lg` kolomnya tinggal satu, jadi di ponsel tidak ada yang berubah.

Dashboard tetap memakai kisi — kartunya hanya dua — tetapi dengan `items-start`, supaya yang
pendek tidak ikut diregangkan ketika Pareto-nya memanjang oleh data sungguhan.

Uji E2E `kartu analitik berakhir di ujung isinya` mengukur jarak dari ujung bawah isi
terakhir ke ujung bawah tiap kartu pada lebar 1330px, dan menolak sisa lebih dari 8px.

### Lead time: di mana waktunya habis

| Tahap | Dari → ke |
| --- | --- |
| Respons QA | `dateOfReceived` → `publishedAt` |
| Pengisian departemen | `Cpar.issuedAt` → `submittedAt` |
| Rantai verifikasi | `submittedAt` → `approvedAt` |
| Pemantauan CAPA | `approvedAt` → `closedAt` |

**Median, bukan rata-rata.** Satu klaim yang menggantung berbulan-bulan menarik rata-rata sampai
angkanya tidak menggambarkan klaim mana pun.

**Hari kerja Senin–Jumat, bukan hari kalender.** Seluruh tenggat portal juga hari kerja — CPAR
jatuh tempo H+3 hari kerja, periode pemantauan berjarak sekian hari kerja. Lead time dalam hari
kalender **tidak dapat dibandingkan dengan tenggatnya sendiri**: median 7 hari kalender di sebelah
target 3 hari kerja terbaca seperti keterlambatan padahal mungkin tepat waktu.

`workingDaysBetween()` di `lib/dates.ts` menghitungnya per tanggal kalender Jakarta, dan sejalan
dengan `addWorkingDays` — menghitung balik hasil `addWorkingDays(t, n)` kembali menghasilkan `n`.
Akibatnya angkanya bulat dan mengecil: klaim yang diterima Jumat dan terbit Senin berjarak **1
hari kerja**, bukan 3. Mediannya tetap bisa pecahan saat sampelnya genap, dan setengah hari itu
tidak dibulatkan — pada tahap yang biasanya dua hari, setengah hari adalah seperempatnya.

**Hari libur nasional belum diperhitungkan** (asumsi A-09), sama seperti seluruh perhitungan hari
kerja lain di portal ini. Periode yang melewati libur panjang terhitung lebih lama daripada
kenyataannya; obatnya master hari libur, yang sekaligus akan memperbaiki perhitungan tenggat.

**Jumlah sampel tercetak di tiap baris, dan itu bukan hiasan.** Klaim yang belum disetujui belum
punya lama verifikasi, sehingga median satu tahap bisa berasal dari tiga klaim sementara tahap di
sebelahnya dari empat puluh. Median yang disandingkan tanpa menyebut sampelnya mengundang
perbandingan yang tidak sah. Tahap yang belum pernah dilewati siapa pun bernilai **null**, bukan
nol: nol berarti "selesai seketika", dan menyamakan keduanya membuat tahap yang macet terbaca
sebagai tahap tercepat.

Tanggal yang urutannya terbalik — mis. tanggal diterima tersunting menjadi sesudah tanggal terbit
— dibuang, bukan dihitung negatif. Dibiarkan masuk ia menarik median ke bawah secara diam-diam;
dibuang ia hanya mengurangi sampel yang memang sudah disebutkan.

### Pengulangan: apakah countermeasure-nya bekerja

`Claim.occurrence` (First / Second / Third or more) adalah sinyal mutu terkuat di basis data:
countermeasure yang benar-benar bekerja seharusnya menekan `THIRD_OR_MORE` ke nol.

Warnanya **satu rona yang makin gelap**, bukan tiga warna kategori — pengulangan punya urutan, dan
warna berurut menyampaikan urutan itu tanpa perlu dibaca. Warna status (hijau/kuning/merah)
sengaja tidak dipakai: ia disediakan untuk keadaan yang menuntut tindakan segera, dan memakainya
di sini membuat seluruh portal kehilangan arti merahnya.

Pasangannya **Defek yang paling sering kembali** — Pareto yang hanya menghitung klaim berulang.
Bukan defek terbanyak, melainkan defek yang akar masalahnya belum tersentuh; keduanya sering
berbeda, dan yang kedua itulah yang pantas ditangani lebih dulu.

Klaim yang `occurrence`-nya belum diisi ikut masuk penyebut porsi pengulangan. Dikeluarkan, angka
pengulangan akan tampak lebih besar daripada yang sebenarnya diketahui.

**Satu periode untuk keempatnya**, bukan satu per grafik. Halaman analitik yang tiap grafiknya
menjawab rentang waktu berbeda tidak dapat dipakai membandingkan apa pun: "defek yang sering
terjadi" sepanjang masa di sebelah "klaim bulanan" tahun ini akan terbaca seolah keduanya tentang
periode yang sama. Periodenya hidup di URL, sehingga tautannya dapat dikirim ke orang lain.

Seluruh angka disaring `visibleClaimsWhere` — User Dept. hanya melihat analitik klaimnya sendiri.
Halaman analitik bukan celah untuk membaca klaim departemen lain.

Dua hal yang tidak dihilangkan diam-diam, karena ketiadaan juga temuan: **jenis klaim yang nol**
tetap digambar sebagai batang kosong, dan **draft yang jenisnya belum ditentukan** muncul sebagai
baris abu "Belum diisi". Tanpa baris terakhir itu, total grafik jenis klaim tidak akan cocok
dengan grafik klaim bulanan di sebelahnya — dan selisih yang tidak dijelaskan membuat seluruh
halaman tidak dipercaya.

Departemen penanggung jawab dibaca dari CPAR, bukan dari klaim, jadi **hanya klaim yang sudah
diterbitkan CPAR yang terhitung.** Itu memang pertanyaannya — departemen mana yang paling sering
menimbulkan klaim — dan klaim yang di-ignore atau belum ditindaklanjuti belum punya penanggung
jawab.

### `groupBy` sempat lolos dari penyaring soft delete

Ditemukan justru lewat halaman ini: grafik jenis klaim menyebut 14, grafik klaim bulanan menyebut
13, pada periode yang sama. Sebabnya `groupBy` tidak terdaftar di `READ_OPERATIONS`
(`lib/db.ts`), sehingga ia **tidak ikut disaring `deletedAt: null`** sementara `findMany` ikut.

Yang terdampak bukan hanya grafik:

- **gerbang evidence CPAR** menghitung lampiran lewat `groupBy` — berkas yang sudah dihapus tetap
  terhitung, dan submit final lolos atas bukti yang tidak ada lagi;
- **lembar CPAR** mencetak jumlah evidence dari hitungan yang sama;
- **pemakaian part** di Master Data ikut menghitung klaim yang sudah dihapus.

Tidak ada satu pun pemanggil yang menginginkan baris terhapus ikut terhitung, jadi yang diperbaiki
daftarnya — bukan tiap pemanggilnya satu per satu. Satu uji E2E menjaganya: total grafik jenis
klaim harus sama dengan jumlah seluruh bulan pada grafik di sebelahnya. Selisih seperti itu tidak
terlihat dari grafiknya, hanya dari angkanya yang dijumlahkan.

## Paket klaim

Tombol **Download claim package** di halaman klaim menurunkan seluruh lembar cetak dan evidence
satu klaim sebagai satu arsip ZIP. Dipakai saat klaim harus keluar dari portal: ke pelanggan, ke
auditor, atau ke map mutu yang disimpan terpisah.

```
NID-CC-26-10-0008/
  ISI-PAKET.txt
  01 Dokumen cetak/        Bad News, Quick Info, CPAR, Monitoring, A3 — tiap versi
  02 Foto part/
  03 Pembatalan klaim/
  04 CPAR - Initial Document Request/
  05 CPAR - Evidence tindakan/
  06 CPAR - Other Supporting Evidence/
  07 Monitoring - Item yang dipantau/
  08 Monitoring - Evidence periode/
```

Nama berkas memakai **judul yang terbaca**, bukan nama berkas dari kamera: nama dokumen awal,
bunyi tindakan, nomor periode, atau judul yang diketik pengunggahnya. Nama aslinya tetap tercatat
di `ISI-PAKET.txt`. Folder yang kosong tidak dibuat.

### Tiga hal yang dijaga

**Dokumen yang belum pernah dibuat tidak diam-diam hilang.** PDF portal ini snapshot yang lahir
pada peristiwa tertentu — Bad News saat terbit, CPAR saat disetujui. Klaim yang belum sampai ke
sana memang belum punya berkasnya, dan paket yang menghilangkannya tanpa kata akan terbaca sebagai
paket lengkap. `ISI-PAKET.txt` menyebutnya di bawah **BELUM PERNAH DIBUAT**, dan pop-upnya
memperingatkan sebelum diunduh.

**Berkas yang hilang dari disk tidak menjatuhkan seluruh paket.** Ia dicatat di bawah **GAGAL
DIBACA** dan sisanya tetap terunduh — paket yang gagal seluruhnya karena satu berkas lama yang
terlanjur terhapus adalah paket yang tidak pernah bisa dibuat.

**Yang tidak dipilih ikut tertulis**, lengkap dengan jumlahnya per bagian, sehingga penerimanya
tahu paketnya sengaja disaring dan bukan kebetulan kurang.

### Pop-up pemilihan

Seluruh evidence tercentang sejak awal: paket yang diminta orang hampir selalu paket lengkap, dan
pilihan dipakai untuk **membuang** — foto mentah yang berat, atau lampiran internal yang tidak
untuk pelanggan. Memulai dari kosong berarti tiap paket lengkap menuntut dua puluh klik. Lembar
cetak selalu ikut; itulah isi pokok paketnya.

Dikirim sebagai **form POST biasa**, bukan `fetch`: unduhannya ditangani peramban sendiri,
sehingga tidak ada arsip puluhan megabyte yang harus disusun sebagai blob di memori peramban
ponsel. Daftar id juga terlalu panjang untuk query string pada klaim berisi puluhan lampiran.

Satu jebakan yang sempat memakan waktu: menutup pop-up lewat `DialogClose` pada tombol submit
melepas form dari DOM **di tik yang sama** dengan submit-nya, dan peramban membatalkan permintaan
yang belum sempat berangkat. Gejalanya menyesatkan — tombolnya bekerja, pop-upnya menutup, dan
tidak ada apa pun yang terunduh. Pop-upnya kini ditutup setelah jeda.

### Penulis ZIP sendiri, tanpa pustaka

`lib/zip.ts`, sekitar 200 baris, metode **STORE** saja. Dua alasannya berasal dari tempat portal
ini berjalan: tiap dependensi baru adalah satu pemasangan lagi di ponsel lewat Termux, dan isi
paket hampir seluruhnya JPEG dan PDF yang **sudah terkompresi** — deflate atasnya hanya
menghabiskan CPU ponsel untuk penghematan nyaris nol.

Yang disederhanakan disebut terang-terangan: tanpa ZIP64, tanpa enkripsi. Batas 4 GB dijaga dan
**dilempar sebagai galat**, bukan dibiarkan menghasilkan arsip rusak yang baru ketahuan saat orang
membukanya. Nama berkas ditandai UTF-8 (bendera bit 11) supaya huruf beraksen tidak rusak di
Windows, `..` dan pemisah folder dibuang dari tiap ruas nama, dan nama yang bertabrakan diberi
nomor alih-alih saling menimpa.

Arsipnya **dialirkan**, bukan disusun utuh di memori: paket satu klaim dapat berisi puluhan foto,
dan lonjakan itulah yang membuat Android menghentikan Termux.

## Pemantauan CAPA: apa yang diukur, dan angkanya

Modul 4 menanyakan satu hal — apakah countermeasure benar-benar bekerja — dan menjawabnya dengan
dua jenis masukan yang saling melengkapi.

### Item yang dipantau

Ditetapkan **sekali, di muka**, bersama jadwal periode (`startMonitoring`), lalu disalin sebagai
baris `MonitoringCheck` ke setiap periode. Dua akibatnya disengaja:

- **Periode dapat dibandingkan.** Item yang sama pada periode 1 dan periode 3 membuat "membaik"
  punya arti. Daftar yang boleh berubah di tengah jalan membuat perbandingan itu hilang.
- **Effective ditahan selama masih ada item tanpa bukti.** Item inilah yang ditetapkan sendiri
  sebagai ukuran efektivitasnya; menyatakan berhasil tanpa melampirkannya berarti menilai dari
  ingatan. **Not Effective tidak ditahan** — kegagalan tidak perlu dibuktikan dengan berkas yang
  justru tidak pernah berhasil dikumpulkan.

Terpenuhi atau belum ditentukan dari **ada tidaknya berkas**, bukan centang terpisah — aturan yang
sama dengan evidence CPAR. Itemnya terikat siklus: siklus baru setelah Not Effective menetapkan
itemnya sendiri, karena countermeasure-nya pun sudah berubah.

#### Hasil pemantauan tiap item

Tiap item pada tiap periode punya **catatan hasil pemantauan** dan **judgement**-nya sendiri,
memakai kosakata yang sama dengan judgement 4M1E pada analisis akar masalah:

| Judgement | Catatan | Artinya |
| --- | --- | --- |
| **OK** | opsional | Hasilnya sesuai yang diharapkan |
| **NG** | **wajib** | Temuan menyimpang — "NG" sendirian tidak memberi tahu apa pun kepada yang harus memperbaikinya |
| **OK-NI** | **wajib** | Hasilnya memuaskan tetapi standarnya masih perlu dirapikan |

`OK_NEED_IMPROVEMENT` ada karena memaksa semua temuan menjadi OK atau NG menghilangkan
satu-satunya catatan yang akan memunculkan tindakan pencegahan. `PENDING` adalah keadaan awal,
bukan keputusan — skemanya tidak menerimanya dari manusia.

Dijaga izin **`monitoring.evidence.upload`**, bukan `monitoring.setEffectiveness`: yang mencatat
hasil tiap item adalah orang yang mengerjakan pemantauannya, dan keputusan Effective atas
periodenya tetap terpisah di tangan verifier. Izin yang lebih sempit akan membuat departemen
pelaksana mengumpulkan bukti tetapi tidak boleh menuliskan apa yang ia temukan.

Hasilnya dapat diubah selama periodenya belum dinilai — temuan awal sering direvisi setelah data
berikutnya masuk, dan yang mengunci semuanya adalah penilaian periode.

**Effective ditahan oleh dua hal**, bukan satu: item tanpa berkas, dan item yang belum dinilai.
Berkas saja bukan kesimpulan — item yang buktinya ada tetapi tidak pernah dinilai adalah item yang
tidak pernah dibaca siapa pun. Item yang hasilnya **NG tidak menahan apa pun**: NG pada satu item
check tidak selalu berarti countermeasure-nya gagal, dan yang berwenang memutuskan itu verifier,
bukan aturan di `lib/monitoring.ts`. Yang dijamin hanya bahwa keputusannya diambil sambil melihat
NG itu — jumlahnya tertulis pada ringkasan periode, juga saat kartunya tertutup.

### Angka produksi dan inspeksi

Tiap periode menampung dua tabel yang barisnya bertambah sesuai frekuensi pencatatan di pabrik —
harian, per shift, atau per lot. Portal tidak memaksakan salah satunya.

| | Tanggal | Jumlah | OK | NG |
| --- | --- | --- | --- | --- |
| **Produksi** | tanggal produksi | jumlah produksi | | |
| **Inspeksi** | tanggal inspeksi | jumlah diperiksa | | |

Dua aturan pada angkanya:

1. **`OK + NG` harus sama persis dengan `quantity`.** Tiap part yang dihitung punya satu
   keputusan: OK atau NG. Tidak ada kategori ketiga, jadi selisih berapa pun berarti ada angka
   yang salah ketik — dan itulah yang paling sering terjadi, karena ketiganya disalin dari lembar
   lain.

   Aturan ini semula hanya satu arah: menolak yang melebihi, membiarkan yang kurang, dengan alasan
   sisanya "belum diperiksa". Alasan itu keliru untuk form ini — kolom jumlahnya adalah **yang
   diproduksi** dan **yang diperiksa**, bukan yang direncanakan. Baris 5.000 / OK 2.000 / NG 100
   lolos tanpa suara, lalu masuk ke rekap dan grafik sebagai NG 4,8% padahal 2.900 part tidak
   pernah dipertanggungjawabkan. Yang dicatat sebagian cukup ditulis apa adanya: jumlahnya diisi
   sebanyak yang memang sudah diperiksa, dan sisanya menjadi baris tersendiri.

   `resultBalance()` dipakai bersama oleh tiga pihak yang harus sepakat: petunjuk langsung di form
   saat diketik, penolakan Zod saat dikirim, dan penanda merah pada baris lama yang terlanjur
   tersimpan sebelum aturan ini ada.
2. **Bagian NG dihitung dari `OK + NG`, bukan dari `quantity`.** Keduanya kini selalu sama, jadi
   aturan ini tidak lagi mengubah angkanya — tetapi tetap ditulis begitu supaya baris lama yang
   tidak seimbang tidak melaporkan NG lebih rendah daripada yang sebenarnya.

Tanggalnya adalah tanggal produksi atau inspeksinya, bukan tanggal barisnya dibuat, sehingga angka
yang dimasukkan terlambat tetap jatuh pada harinya.

### Rekap: tabel kalender dan dua grafik

`calendarRows()` menggabungkan seluruh baris siklus berjalan **per tanggal kalender Jakarta** — dua
shift pada hari yang sama adalah satu hari, bukan dua. Tanggal tanpa catatan tidak diisi baris
hampa: pada rentang sebulan, deretan nol akan menenggelamkan hari yang benar-benar diukur.

Grafiknya **dua, bukan satu dengan dua sumbu**:

| Grafik | Menjawab |
| --- | --- |
| Bagian NG per tanggal (garis) | apakah cacatnya menurun |
| Jumlah per tanggal (batang) | seberapa besar dasarnya — 1 NG dari 10 bukan 1 dari 10.000 |

Dua skala pada satu sumbu adalah kesalahan grafik yang paling sering terjadi: garis yang turun
tampak naik tergantung mana yang kebetulan dipasang di kiri. Keduanya berbagi skala waktu yang
sama, jadi tetap terbaca bersisian.

Ditulis sebagai **SVG langsung di komponen server**, tanpa pustaka grafik: aturan proyek hanya
mengizinkan shadcn/ui + Tailwind, dan lembar cetak harus memuat gambar yang sama tanpa menunggu
JavaScript apa pun berjalan. Warnanya biru `#1d4ed8` (produksi) dan jingga `#d97428` (inspeksi) —
pasangan yang lolos pemeriksaan keterbacaan buta warna (ΔE 31,8 protanopia, 30,9 tritanopia) dan
keduanya berkontras cukup di atas kartu putih. Identitas seri tidak pernah hanya warna: tiap
grafik punya legenda, dan tabelnya memuat angka yang tepat.

Lembar cetak monitoring memuat daftar item sebagai **matriks**: satu baris per item, satu kolom
per periode berisi judgement-nya, dan satu kolom catatan yang menyatukan temuan tiap periode
dengan penanda `P1:`, `P2:`. Satu kolom catatan per periode akan menyempitkan tabel sampai tidak
terbaca begitu periodenya lebih dari tiga. Tabel angka per tanggal beserta totalnya ikut tercetak,
dan lembarnya tetap satu halaman A4.

### Periode dapat ditutup

Tiap kartu periode adalah `<details>`, jadi dapat ditutup dan dibuka tanpa JavaScript, dengan
dukungan papan ketik dan pembaca layar yang sudah melekat pada elemennya. **Periode yang masih
menunggu penilaian terbuka sejak awal; yang sudah dinilai tertutup** — yang sudah selesai tidak
lagi dikerjakan siapa pun, dan membiarkannya terbentang hanya mendorong periode yang justru perlu
diisi jauh ke bawah layar. Siapa pun tetap boleh membuka atau menutup sendiri.

Yang tertutup tetap menyebutkan keadaannya pada baris ringkas — berapa item sudah berbukti, berapa
baris angka, dan berapa NG-nya. Tanpa itu, menutup periode berarti menyembunyikan keadaannya, dan
orang harus membuka satu per satu untuk tahu mana yang perlu dikerjakan — justru lebih lambat
daripada menggulir.

## State machine klaim

`src/lib/claim-state.ts` memuat satu-satunya daftar perpindahan status yang sah. Perpindahan
yang tidak ada di tabel itu ditolak dengan `IllegalTransitionError` (HTTP 409), termasuk ketika
server action dipanggil langsung tanpa lewat UI.

Pemeriksaan role sengaja dilakukan dua kali, oleh dua tabel berbeda:

| Lapis | Pertanyaan yang dijawab | Berkas |
|---|---|---|
| `assertCan` | Boleh melakukan aksi ini, pada klaim ini, pada status ini? | `lib/permissions.ts` |
| `assertTransition` | Perpindahan status ini sah bagi kapasitas tersebut? | `lib/claim-state.ts` |

Keduanya harus lolos, sehingga satu kekeliruan di salah satu tabel tidak cukup untuk melompati
tahap. `tests/unit/claim-state.test.ts` memeriksa seluruh 144 pasangan status: 14 yang sah harus
diterima, 130 sisanya harus ditolak.

## Beberapa CPAR dalam satu klaim

Satu klaim dapat menerbitkan **lebih dari satu** CPAR. Masing-masing berdiri sendiri: nomor,
departemen penanggung jawab, section, rantai verifikasi, dan pemantauannya terpisah.

Yang menuntutnya kenyataan di lapangan. Satu klaim sering berakar di dua tempat sekaligus —
cacat injeksi di Produksi, lolosnya ke pelanggan di Warehouse — dan memaksa keduanya ke dalam
satu CPAR berarti satu departemen menandatangani analisis departemen lain. Akar kedua itu pun
biasanya baru terlihat **dari** analisis CPAR pertama, jadi `claim.followUp` tetap terbuka
sepanjang rantai CPAR, termasuk setelah klaim ditutup.

Tipe CFT tidak digantikan ini dan tetap dipakai: **CFT** untuk satu akar yang pemecahannya
butuh banyak departemen, **CPAR terpisah** untuk akar yang memang berbeda.

### Status klaim adalah turunan, bukan nilai yang disetel

Dulu tahap CPAR **adalah** status klaim — sah selama hanya ada satu CPAR — dan sebelas tempat
di empat berkas aksi menulis `Claim.status` secara langsung. Dengan dua CPAR hal itu runtuh:
yang terakhir menyimpan yang menang, dan klaim terbaca "approved" padahal ada CPAR yang belum
tersentuh.

Sekarang tiap CPAR menyimpan tahapnya sendiri (`Cpar.status`, enum `CparStatus`), dan status
klaim dihitung `server/claim-status.ts` dengan satu aturan:

> **Klaim berada pada tahap CPAR yang paling tertinggal, dan baru tertutup ketika seluruh
> CPAR-nya tertutup.**

Itu pula jawaban yang diberikan orang ketika ditanya "klaim ini sampai mana" — selalu pekerjaan
yang belum selesai, bukan yang sudah.

`REVISION` berperingkat **di bawah** `UNDER_VERIFICATION` meski terjadi sesudahnya: CPAR yang
dikembalikan untuk revisi kembali menjadi pekerjaan yang belum selesai. Urutan lengkapnya ada di
`lib/cpar-stage.ts`, dipisahkan dari `claim-status.ts` supaya halaman dapat memakainya tanpa
menarik klien basis data.

`Claim.closedAt` mengikuti CPAR yang **terakhir** tertutup, bukan yang pertama — dasbor
menghitung ketepatan waktu penutupan dari kolom itu.

**Tahapnya disimpan, bukan diturunkan dari stempel waktu.** Alasannya satu dan konkret: pada
keputusan REVISE, `submittedAt` sengaja tidak dikosongkan — lembar itu memang pernah dikirim —
sehingga REVISION dan UNDER_VERIFICATION tidak dapat dibedakan dari timestamp mana pun tanpa
menebak lewat gabungan `lockedAt` dan siklus verifikasi terakhir.

### Yang ikut berpindah induk

| Tabel | Dulu | Sekarang |
|---|---|---|
| `MonitoringPeriod`, `MonitoringCheckItem` | `claimId` | `cparId` (+ `claimId` denormalisasi) |
| `ImprovementReport` | `claimId` | `cparId` (+ `claimId` denormalisasi) |
| `GeneratedDocument` | `claimId` | `cparId` nullable — terisi untuk CPAR/MONITORING/A3, kosong untuk Bad News dan Quick Information |

Nomor periode pemantauan bernilai ulang per CPAR: dua CPAR pada satu klaim sama-sama punya
periode 1 pada siklus 1, dan keduanya sah.

### Halaman detail klaim memuat daftar CPAR-nya

Kartu **CPAR** pada `Claims → Detail` menyebut tiap CPAR klaim itu satu per satu, bukan hanya
menyatakan bahwa sebuah CPAR ada: nomornya sebagai tautan, badge tahapnya, chip tenggat, siklus,
departemen penanggung jawab, jenis penanganan beserta anggota CFT, verifier User Dept. Head yang
ditunjuk, kemajuan pengisian, dan tanggal terbit/kirim/setujui. Tombol **Buka CPAR** ada pada
tiap baris, dan **Buka pemantauan** muncul begitu CPAR itu sampai tahap pemantauan.

Dua hal yang sengaja diputuskan di sini:

- **Badge tahap CPAR dipisah dari badge status klaim** (`CparStageBadge`, bukan `StatusBadge`),
  meski tampilannya sama persis. Keduanya mengukur hal yang berbeda: status klaim adalah tahap
  CPAR yang paling tertinggal, jadi pada klaim dengan dua CPAR badge di kepala halaman memang
  akan berbeda dari salah satu badge di bawahnya. Menyatukannya ke satu komponen hanya akan
  mengundang pemakaian yang tertukar tanpa ada yang menghalangi. Warnanya tetap satu sistem
  (`CPAR_STAGE_TONE` memakai tone yang sama), supaya keduanya terbaca sebagai satu bahasa.
- **Kemajuan pengisian memakai `missingRequiredSections`**, helper yang sama dengan gerbang submit
  final — bukan penyaring sendiri. Hitungan naif "berapa baris `isRequired` yang terisi" akan
  berselisih dengannya, karena gerbang itu mengecualikan section turunan (isinya dibaca dari
  klaim) dan section yang sudah dicabut, yang barisnya masih ada di CPAR lama dengan `isRequired`
  menyala dan isi kosong selamanya. Kartu yang menulis "7 dari 8" sementara tombol submit-nya
  menerima lembar itu adalah kartu yang berbohong.

### Rute: id CPAR, dengan tautan lama tetap hidup

`/cpar/[id]` dan `/monitoring/[id]` kini berkunci **id CPAR**. Keduanya dulu berkunci id klaim,
dan id itu sudah tersebar di email notifikasi, bookmark, dan tautan yang ditempel di chat grup.
Karena itu id klaim tetap dilayani: satu CPAR → dialihkan ke sana, lebih dari satu → dialihkan ke
halaman klaim yang memuat daftarnya. Halaman cetak melakukan hal yang sama lewat `resolveCparId`
di `server/print-data.ts`.

Ekspor Excel kini **satu baris per CPAR**, bukan per klaim. Menggabungkannya menjadi satu sel
bukan jalan keluar: kolom tenggat dan tanggal persetujuan bertipe tanggal, dan `"12/01 | 03/02"`
bukan tanggal bagi Excel maupun bagi rumus yang dipakai orang di atasnya. Klaim tanpa CPAR tetap
muncul satu baris dengan kolom CPAR kosong.

Lead time di Claim Analytics memakai batas perjalanan klaim: CPAR yang **pertama** terbit sampai
yang **terakhir** rampung. Selama masih ada CPAR yang belum disetujui, tahap itu dihitung belum
lewat — bukan diambil dari CPAR yang kebetulan sudah selesai.

## Diagram alur status

Empat belas perpindahan yang sah, dengan kapasitas yang boleh memicunya. Diagram ini
dijaga `tests/unit/readme-diagram.test.ts`: bila `src/lib/claim-state.ts` berubah tanpa
diagramnya ikut diperbarui, unit test gagal — supaya gambar ini tidak pelan-pelan
berbohong seiring kode bergerak.

```mermaid
stateDiagram-v2
    direction TB

    [*] --> DRAFT

    DRAFT --> PENDING_QA_HEAD_REVIEW: claim.submit · QA
    REVISION_REQUESTED --> PENDING_QA_HEAD_REVIEW: claim.submit · QA
    PENDING_QA_HEAD_REVIEW --> REVISION_REQUESTED: claim.review.revise · QA Head
    PENDING_QA_HEAD_REVIEW --> PUBLISHED: claim.review.approve · QA Head

    PUBLISHED --> IGNORED: claim.ignore · QA
    PUBLISHED --> CPAR_ISSUED: claim.followUp · QA

    CPAR_ISSUED --> CPAR_IN_PROGRESS: cpar.section.fill · dept
    CPAR_IN_PROGRESS --> CPAR_UNDER_VERIFICATION: cpar.submitFinal · QA
    CPAR_REVISION --> CPAR_UNDER_VERIFICATION: cpar.submitFinal · QA

    CPAR_UNDER_VERIFICATION --> CPAR_REVISION: cpar.verify · 1 dari 4 menolak
    CPAR_UNDER_VERIFICATION --> CPAR_APPROVED: cpar.verify · keempatnya setuju

    CPAR_APPROVED --> CAPA_MONITORING: monitoring.start · QA
    CAPA_MONITORING --> CPAR_REVISION: monitoring.setEffectiveness · Not Effective
    CAPA_MONITORING --> VERIFIED_CLOSED: monitoring.submitReport · QA

    IGNORED --> [*]
    VERIFIED_CLOSED --> [*]
```

Dua lingkaran yang membuat portal ini bukan sekadar daftar status: `CPAR_UNDER_VERIFICATION
⇄ CPAR_REVISION` (verifier menolak, siklus naik, verifikasi diulang dari awal) dan
`CAPA_MONITORING → CPAR_REVISION` (countermeasure terbukti tidak efektif di lapangan,
sehingga analisisnya dibuka kembali).

Empat kapasitas verifier wajib itu — QA Dept. Head, User Dept. Head, Factory Manager,
President Director — tidak seluruhnya berasal dari role. Kapasitas **User Dept. Head
ditunjuk per CPAR**, dipilih dari anggota Main Responsible Department saat CPAR diterbitkan,
dan disimpan di `Cpar.userHeadVerifierId`.

Alasannya ditemukan di produksi: ada departemen yang tidak punya satu pun pemegang role
`USER_HEAD` — QA, misalnya. CPAR yang penanggung jawabnya departemen itu berhenti selamanya
pada tiga dari empat keputusan, tanpa apa pun di layar yang menyebutkan apa yang kurang.
Dua akibat lanjutannya ikut ditangani: satu orang kini dapat memegang dua kapasitas sekaligus
(QA Dept. Head yang juga ditunjuk sebagai User Dept. Head memutuskan dua kali, sekali untuk
tiap kapasitas, dan rantai mencatat keduanya terpisah), dan kapasitas yang dipakai dikirim
eksplisit lalu diperiksa ulang di server — bukan ditebak dari role pengirimnya.

## Diagram arsitektur

```mermaid
flowchart TB
    subgraph browser["Peramban"]
        ui["Server Component + form<br/>shadcn/ui · Tailwind"]
    end

    subgraph next["Next.js App Router"]
        mw["middleware.ts<br/><i>penjaga route</i>"]
        sa["Server Actions<br/><i>validasi Zod</i>"]
        print["/print/[doc]/[id]<br/><i>halaman cetak</i>"]
        api["/api/reminders · /api/claims/export"]
    end

    subgraph rules["Aturan — satu sumber kebenaran"]
        perm["lib/permissions.ts<br/>can(user, action, claim)"]
        state["lib/claim-state.ts<br/>assertTransition()"]
    end

    subgraph side["Efek samping"]
        mail["Nodemailer + React Email"]
        pdf["Puppeteer → PDF"]
        files["storage.ts → disk"]
    end

    db[("MySQL 8.4<br/>Prisma · soft delete")]

    ui --> mw --> sa
    sa --> perm
    sa --> state
    sa --> db
    sa -. "after() — pasca-commit" .-> mail
    sa -. "after() — pasca-commit" .-> pdf
    sa --> files
    print --> pdf
    api --> sa
    db --> ui

    classDef rule fill:#fef3c7,stroke:#b45309,color:#1f2933
    class perm,state rule
```

Tiga hal yang diperlihatkan diagram ini dan mudah hilang dari pandangan saat membaca kode:

- **Aturan dipanggil dari server action, bukan dari komponen.** UI menyembunyikan tombol
  sebagai kesopanan; yang menolak perbuatan adalah `can()` dan `assertTransition()`.
- **Email dan PDF berjalan sesudah transaksi commit** (`after()`, panah putus-putus).
  SMTP yang mati tidak membatalkan perpindahan status, dan transaksi yang di-rollback
  tidak menyisakan email yang terlanjur keluar. Penulisan berkas tidak begitu: ia terjadi
  di dalam aksi (panah utuh), karena jalur penyimpanannya harus sudah pasti sebelum
  barisnya ditulis ke basis data.
- **Halaman cetak adalah route biasa.** PDF dirender dari `/print/[doc]/[id]`, sehingga
  `?preview=1` di peramban benar-benar menggambarkan hasil cetaknya.

## Progres fase

- [x] **Fase 0** — Scaffold, shell UI, login, docker-compose
- [x] **Fase 1** — Prisma schema, migrasi, seed, Auth.js + RBAC
- [x] **Fase 2** — State machine + unit test, Modul 1
- [x] **Fase 3** — PDF Bad News & Quick Info, mailer, template email
- [x] **Fase 4** — Modul 2 (Follow Up / Ignore, CPAR ID)
- [x] **Fase 5** — Modul 3 (CPAR form, verifikasi, siklus revisi)
- [x] **Fase 6** — Modul 4 (monitoring, Not Effective, Verified Closed)
- [x] **Fase 7** — Worker cron, dashboard, claim list, master data
  - [x] Claim list server-side: pencarian, filter, urutan, paginasi
  - [x] Dasbor CPAR: daftar tersaring + tabel action/evidence pending
  - [x] Pengingat terjadwal (§8 #6, #8, #12)
  - [x] Master data CRUD — delapan daftar acuan
  - [x] Ekspor Excel daftar klaim (membawa penyaring yang sedang berlaku)
  - [x] Dashboard + grafik (kartu ringkas, klaim per bulan, pareto NC detail, tabel tindakan)
- [x] **Fase 8** — E2E Playwright, README final
  - [x] Harness E2E: basis data + penyimpanan sendiri, server mode produksi di port 3100
  - [x] Happy path penuh: draft kosong → Verified Closed (12 uji, satu klaim berurutan)
  - [x] Skenario Not Effective: siklus naik, verifikasi diulang, lalu ditutup
  - [x] README final + diagram state & arsitektur (Mermaid, dijaga unit test)

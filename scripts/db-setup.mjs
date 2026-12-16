import os from "node:os";

import "dotenv/config";
import mariadb from "mariadb";

import { parseUrl } from "./lib/db.mjs";

/**
 * Menyiapkan basis data dan akun portal dalam satu perintah.
 *
 * Skrip ini ada karena penyiapan manualnya terbukti rapuh, bukan karena rumit. Urutannya
 * cuma empat pernyataan SQL, tetapi tiap pernyataan punya satu cara gagal diam-diam yang
 * khas MySQL di Termux, dan ketiganya pernah terjadi berturut-turut pada satu pemasangan:
 *
 *   1. `mysql -u …` tanpa host memakai socket lokal. Bila socket itu tidak ada —
 *      lumrah di Termux — perintahnya berhenti dengan ERROR 2002 **sebelum menyentuh
 *      server**, dan keluarannya tidak menyerupai kegagalan penyiapan sama sekali.
 *   2. `mariadb-install-db` membuat akun anonim ''@'localhost'. Dalam pencocokan akun
 *      MySQL host yang lebih spesifik menang, jadi akun itu membajak 'ncc'@'%' pada
 *      koneksi dari localhost — gejalanya "Access denied" yang terbaca seperti kata sandi
 *      salah.
 *   3. Perintah berbaris banyak yang disalin di papan ketik ponsel sering terpotong, dan
 *      yang terpotong tidak memberi tanda apa pun.
 *
 * Karena itu skrip ini tidak hanya menjalankan SQL-nya, tetapi **membuktikan hasilnya**:
 * di akhir ia menyambung ulang memakai DATABASE_URL yang sama persis dengan yang dipakai
 * portal, lalu melaporkan apa yang sebenarnya terjadi.
 *
 *   node scripts/db-setup.mjs [--admin-user=root] [--admin-password=…]
 *
 * Aman diulang: seluruhnya IF NOT EXISTS, dan tidak ada satu pun pernyataan yang membuang
 * data.
 */

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");

const ok = (text) => console.log(`  ✓ ${text}`);
const info = (text) => console.log(`  · ${text}`);
const fail = (text, hint) => {
  console.error(`  ✗ ${text}`);
  if (hint) console.error(`      → ${hint}`);
  process.exitCode = 1;
};

/**
 * Akun yang dicoba untuk menyiapkan, berurutan.
 *
 * Tidak ada yang ditebak diam-diam: nama akun yang berhasil dilaporkan, kata sandinya
 * tidak pernah dicetak. Pemasangan Termux lazimnya mengizinkan root tanpa kata sandi,
 * sedangkan docker-compose repo ini memakai `ncc`.
 */
function adminCandidates(portalPassword) {
  const named = flag("admin-user");

  if (named) return [{ user: named, password: flag("admin-password") ?? "", label: `--admin-user=${named}` }];

  const envUser = process.env.DB_ADMIN_USER;
  const candidates = [];

  if (envUser) {
    candidates.push({ user: envUser, password: process.env.DB_ADMIN_PASSWORD ?? "", label: `DB_ADMIN_USER=${envUser}` });
  }

  const osUser = os.userInfo().username;

  candidates.push(
    { user: "root", password: "", label: "root tanpa kata sandi" },
    { user: osUser, password: "", label: `${osUser} tanpa kata sandi (lazim di Termux)` },
    { user: "root", password: portalPassword, label: "root dengan kata sandi yang sama (docker-compose)" },
  );

  /*
   * Duplikat dibuang: pada mesin yang penggunanya memang `root`, dua kandidat pertama
   * identik, dan daftar kegagalan yang menyebut hal sama dua kali membuat pembacanya
   * mengira ada dua hal berbeda yang gagal.
   */
  const seen = new Set();

  return candidates.filter(({ user, password }) => {
    const key = `${user}\u0000${password}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Saran untuk kegagalan penyiapan yang punya sebab khas.
 *
 * 1006 dengan errno 2 yang paling menyesatkan: servernya jelas menyala dan jelas menerima
 * koneksi, tetapi tidak bisa membuat folder basis data. Lazimnya server itu masih berjalan
 * di atas datadir yang sudah tidak ada lagi — proses lama memegang pegangan ke direktori
 * yang terlanjur dihapus atau dibuat ulang `mysql_install_db`. Ia tetap melayani dari
 * tabel hak yang sudah termuat di memori, sehingga segalanya tampak sehat sampai ada yang
 * hendak menulis direktori baru.
 */
function setupRemedy(error) {
  if (error?.errno === 1006 && /errno: 2\b/.test(String(error.message))) {
    return (
      "Yang melayani Anda kemungkinan besar **server lama** yang masih memegang port,\n" +
      "      bukan server yang baru Anda nyalakan. Begitu datadir-nya dibangun ulang\n" +
      "      `mysql_install_db`, server lama itu berjalan di atas berkas yang sudah tidak\n" +
      "      ada lagi: ia masih menerima koneksi dan masih menerima kata sandi, tetapi\n" +
      "      tidak dapat membuat apa pun yang baru.\n" +
      "\n" +
      "      Cirinya ada di log, dan inilah yang perlu dipastikan lebih dulu:\n" +
      "        tail -25 $PREFIX/var/lib/mysql/*.err | grep -i 'already in use'\n" +
      "      Bila baris itu ada, tiap percobaan menyalakan server memang gugur diam-diam.\n" +
      "\n" +
      "      Matikan menurut PID, lalu pastikan benar-benar mati:\n" +
      "        pgrep -a mariadbd                      # catat PID-nya\n" +
      "        kill -9 <PID> && sleep 3\n" +
      "        pgrep -a mariadbd || echo BERSIH       # harus BERSIH\n" +
      "        mariadbd-safe -u $(whoami) > /dev/null 2>&1 & sleep 8\n" +
      "        pgrep -a mariadbd                      # PID harus BERBEDA dari tadi\n" +
      "      Lalu ulangi: pnpm db:setup"
    );
  }

  return "jalankan ulang setelah memperbaikinya; skrip ini aman diulang";
}

async function connectAs(base, user, password, database) {
  return mariadb.createConnection({ ...base, user, password, database, connectTimeout: 5000 });
}

async function main() {
  const url = process.env.DATABASE_URL;

  if (!url) {
    fail("DATABASE_URL belum diset", "salin .env.example ke .env terlebih dahulu");
    return;
  }

  const target = parseUrl(url);
  const { database, user: portalUser, password: portalPassword } = target;

  if (!database) {
    fail("DATABASE_URL tidak menyebut nama basis data", `contoh: mysql://ncc:ncc@127.0.0.1:3306/ncc_portal`);
    return;
  }

  console.log("Menyiapkan basis data NCC Portal");
  info(`server   : ${target.host}:${target.port}`);
  info(`basis data: ${database}`);
  info(`akun portal: ${portalUser}`);
  console.log();

  // Koneksi admin selalu TCP: `parseUrl` memberi host dan port, tidak pernah socket.
  const base = { host: target.host, port: target.port, allowPublicKeyRetrieval: target.allowPublicKeyRetrieval, ssl: target.ssl };

  let admin = null;
  const refusals = [];

  for (const candidate of adminCandidates(portalPassword)) {
    try {
      // Tanpa `database`: basis datanya justru yang hendak dibuat.
      admin = await connectAs(base, candidate.user, candidate.password, undefined);
      ok(`masuk sebagai ${candidate.label}`);
      break;
    } catch (error) {
      refusals.push(`${candidate.label}: ${error.code ?? error.message}`);
    }
  }

  if (!admin) {
    fail(
      "tidak ada akun pengelola yang bisa dipakai",
      `yang dicoba — ${refusals.join(" | ")}\n` +
        "      Sebutkan sendiri: node scripts/db-setup.mjs --admin-user=root --admin-password=…",
    );
    return;
  }

  /*
   * Basis data uji E2E ikut disiapkan, bukan dibiarkan dibuat harness-nya sendiri.
   *
   * Di Postgres dulu harness itu membuatnya sendiri karena perannya memegang CREATEDB.
   * MySQL memberi hak per basis data, sehingga akun portal tidak akan pernah boleh
   * membuat basis data baru — dan gejalanya muncul jauh dari sebabnya, sebagai E2E yang
   * gagal di global setup dengan "Access denied to database ncc_portal_e2e".
   *
   * Namanya diturunkan dengan aturan yang sama seperti `tests/e2e/database.ts`.
   */
  const databases = [database, `${database}_e2e`];

  try {
    for (const name of databases) {
      await admin.query(
        `CREATE DATABASE IF NOT EXISTS \`${name.replaceAll("`", "``")}\`` +
          " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci",
      );
      ok(`basis data \`${name}\` ada`);
    }

    /*
     * Akunnya dibuat untuk 'localhost' **dan** '%'.
     *
     * Yang 'localhost' bukan kelebihan melainkan keharusan: akun anonim ''@'localhost'
     * mengalahkan '%' pada koneksi dari mesin yang sama, sehingga akun '%' saja akan
     * ditolak dengan "Access denied" yang terbaca seperti kata sandi salah.
     */
    for (const host of ["localhost", "%"]) {
      await admin.query(`CREATE USER IF NOT EXISTS ?@? IDENTIFIED BY ?`, [portalUser, host, portalPassword]);

      for (const name of databases) {
        await admin.query(
          `GRANT ALL PRIVILEGES ON \`${name.replaceAll("`", "``")}\`.* TO ?@?`,
          [portalUser, host],
        );
      }

      ok(`akun '${portalUser}'@'${host}' berhak atas ${databases.map((n) => `\`${n}\``).join(" dan ")}`);
    }

    await admin.query("FLUSH PRIVILEGES");
  } catch (error) {
    fail(`penyiapan gagal: ${error.message}`, setupRemedy(error));
    return;
  } finally {
    await admin.end().catch(() => undefined);
  }

  console.log();

  /*
   * Pembuktian, bukan pengumuman.
   *
   * Yang menentukan bukan "SQL-nya jalan" melainkan "portal bisa masuk", dan keduanya
   * tidak selalu sama — akun bisa terbuat tetapi tertutup oleh akun anonim, atau haknya
   * diberikan pada basis data yang namanya berbeda satu huruf.
   */
  try {
    const portal = await connectAs(base, portalUser, portalPassword, database);

    try {
      const rows = await portal.query("SELECT DATABASE() AS db");
      ok(`portal dapat masuk ke \`${rows[0].db}\` sebagai '${portalUser}'`);
    } finally {
      await portal.end().catch(() => undefined);
    }
  } catch (error) {
    fail(
      `penyiapan selesai, tetapi portal tetap tidak bisa masuk: ${error.message}`,
      "kirim pesan ini apa adanya — penyebabnya bukan penyiapan yang gagal",
    );
    return;
  }

  console.log();
  console.log("Selesai. Berikutnya:");
  console.log("  pnpm db:apply-sql    # bangun tabel");
  console.log("  pnpm db:seed         # isi data awal");
  console.log("  pnpm checkup         # periksa sebelum menjalankan");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

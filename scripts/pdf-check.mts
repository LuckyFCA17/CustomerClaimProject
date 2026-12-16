import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import "dotenv/config";

import type { DocumentKind } from "@/generated/prisma/enums";
import { DOCUMENT_TITLE, closeBrowser, renderPdf } from "@/lib/pdf";
import { EXPECTED_PAPER, checkPdfShape } from "@/lib/pdf-shape";

/**
 * Mencetak kelima dokumen dan memeriksa ukuran kertasnya.
 *
 *   pnpm pdf:check --claim <claimId>
 *   pnpm pdf:check --claim <claimId> --kind CPAR
 *   pnpm pdf:check --claim <claimId> --out ./pdf     # simpan berkasnya
 *
 * Dua hal yang diperiksa, dan keduanya pernah salah tanpa memberi tanda:
 *
 *  · ukuran kertas PDF. Ia ditentukan `@page size` di CSS, bukan oleh argumen `format`
 *    Puppeteer — `preferCSSPageSize: true` membuat CSS yang menang. Jadi satu aturan CSS
 *    yang hilang mengubah CPAR dari A3 mendatar menjadi A4 tegak, dan satu-satunya
 *    gejalanya adalah lembar yang tercetak kecil;
 *  · lembar yang gagal dirender sama sekali. `generateClaimDocuments` sengaja menelan
 *    galat supaya alur klaim tidak ikut batal, sehingga PDF yang rusak hanya muncul
 *    sebagai daftar Documents yang kosong.
 *
 * Perlu Chromium dan portal yang sedang berjalan di APP_URL. Di Termux keduanya bisa:
 * Chromium dipasang lewat repo x11 dan binernya bernama `chromium-browser`.
 */

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  const value = index > -1 ? process.argv[index + 1] : undefined;
  return value && !value.startsWith("--") ? value : undefined;
}

async function main(): Promise<void> {
  const claimId = arg("claim");

  if (!claimId) {
    console.error("\n  --claim <claimId> wajib diisi.\n");
    process.exitCode = 1;
    return;
  }

  const only = arg("kind") as DocumentKind | undefined;
  const outDir = arg("out");
  if (outDir) mkdirSync(outDir, { recursive: true });

  const kinds = (Object.keys(EXPECTED_PAPER) as DocumentKind[]).filter((kind) => !only || kind === only);
  const failures: string[] = [];

  try {
    for (const kind of kinds) {
      try {
        const pdf = await renderPdf({ kind, subjectId: claimId });
        if (outDir) writeFileSync(path.join(outDir, `${kind}.pdf`), pdf);

        const report = checkPdfShape(kind, pdf);
        failures.push(...report.problems);

        const actual = report.paper ? `${report.paper[0]}×${report.paper[1]}mm` : "tidak terbaca";

        console.log(
          `  ${report.ok ? "✓" : "✗"} ${kind.padEnd(11)} ${actual.padEnd(12)} ` +
            `${String(report.pages).padStart(2)} hlm  ` +
            `${String((report.bytes / 1024).toFixed(0)).padStart(4)} KB  ${DOCUMENT_TITLE[kind]}`,
        );
      } catch (error) {
        failures.push(`${kind} gagal dirender: ${error instanceof Error ? error.message : error}`);
        console.log(`  ✗ ${kind.padEnd(11)} gagal dirender`);
      }
    }
  } finally {
    await closeBrowser();
  }

  if (failures.length > 0) {
    console.error(`\n  ${failures.length} masalah:\n`);
    for (const line of failures) console.error(`    ✗ ${line}`);
    console.error("");
    process.exitCode = 1;
    return;
  }

  console.log(`\n  ${kinds.length} dokumen tercetak dengan ukuran kertas dan jumlah halaman yang benar.\n`);
}

await main();

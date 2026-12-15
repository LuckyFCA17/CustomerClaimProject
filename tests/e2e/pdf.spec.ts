import { expect, test } from "@playwright/test";

import type { DocumentKind } from "@/generated/prisma/enums";
import { DOCUMENT_TITLE, closeBrowser, pdfAvailability, renderPdf } from "@/lib/pdf";
import { checkPdfShape } from "@/lib/pdf-shape";

import { USERS, login } from "./portal";

/**
 * Uji terima pencetakan PDF.
 *
 * Yang dibuktikan di sini bukan tata letaknya melainkan **bahwa rantainya utuh**:
 * Chromium ditemukan, route cetak menjawab, token cetak diterima, dan byte yang keluar
 * benar-benar PDF dengan ukuran kertas yang semestinya. Rantai itu menyentuh banyak hal
 * yang berubah belakangan — `GeneratedDocument` dengan kolom `cparKey`, `snapshot` yang
 * kini kolom Json MySQL — dan tak satu pun perubahan itu pernah diuji ujung ke ujung.
 *
 * Dilewati, bukan digagalkan, bila Chromium tidak ada. Android tidak punya Chromium
 * headless, jadi menggagalkannya di sana berarti satu kegagalan permanen yang lambat laun
 * diabaikan orang — dan kegagalan yang diabaikan lebih buruk daripada uji yang dilewati
 * dengan alasan tertulis.
 */

/**
 * Tiga lembar, bukan lima.
 *
 * Lembar pemantauan dan A3 menggambarkan CPAR yang sudah sampai tahap pemantauan, dan
 * data seed berhenti jauh sebelum itu. Keduanya dilalui `happy-path.spec.ts` yang memang
 * menjalankan seluruh state machine; menirunya di sini hanya akan menyalin alur panjang
 * itu demi dua berkas, dan uji terima yang lambat adalah uji terima yang dimatikan.
 */
const CLAIM_LEVEL: readonly DocumentKind[] = ["BAD_NEWS", "QUICK_INFO"];
const CPAR_LEVEL: readonly DocumentKind[] = ["CPAR"];

test.describe("pencetakan PDF", () => {
  test.skip(!pdfAvailability().available, "Chromium tidak tersedia di lingkungan ini");

  // Merender tiga dokumen lewat peramban sungguhan; jauh lebih lambat daripada uji UI.
  test.setTimeout(180_000);

  test("mencetak lembar klaim dan CPAR dengan ukuran kertas yang benar", async ({ page, baseURL }) => {
    /*
     * `renderPdf` berjalan di dalam proses uji ini, bukan di server, dan ia menyusun URL
     * cetak dari APP_URL. Tanpa baris ini ia akan menunjuk port 3000 — server
     * pengembangan dengan basis data yang berbeda — dan yang tercetak adalah klaim orang
     * lain, atau tidak ada sama sekali.
     */
    process.env.APP_URL = baseURL;

    await login(page, USERS.qaHead);

    // Id diambil dari portal, bukan dari basis data: yang hendak dibuktikan adalah rantai
    // yang dilalui orang, dan orang sampai ke lembar cetak lewat halaman klaim.
    await page.goto("/claims");

    const claimHrefs = await page.locator('a[href^="/claims/"]').evaluateAll((links) =>
      [...new Set(links.map((link) => link.getAttribute("href") ?? ""))].filter((href) =>
        /^\/claims\/[^/]+$/.test(href),
      ),
    );

    expect(claimHrefs.length, "seed harus menyediakan sedikitnya satu klaim").toBeGreaterThan(0);

    /*
     * Dicari klaim yang **punya CPAR**, bukan yang pertama di daftar.
     *
     * Seed membuat tiga klaim dan hanya satu yang sudah menerbitkan CPAR; urutan daftar
     * ditentukan tanggal, bukan kelengkapan. Mengambil yang pertama membuat uji ini gagal
     * atau lulus menurut hal yang tidak ada hubungannya dengan pencetakan.
     */
    let claimId: string | undefined;
    let cparId: string | undefined;

    for (const href of claimHrefs) {
      await page.goto(href);

      const cparHref = await page
        .locator('a[href^="/cpar/"]')
        .first()
        .getAttribute("href", { timeout: 3_000 })
        .catch(() => null);

      if (cparHref) {
        claimId = href.split("/").pop();
        cparId = cparHref.split("/").pop();
        break;
      }
    }

    expect(claimId, "seed harus menyediakan satu klaim yang sudah menerbitkan CPAR").toBeTruthy();
    expect(cparId, "klaim itu harus punya tautan ke CPAR-nya").toBeTruthy();

    const targets: { kind: DocumentKind; subjectId: string }[] = [
      ...CLAIM_LEVEL.map((kind) => ({ kind, subjectId: claimId as string })),
      ...CPAR_LEVEL.map((kind) => ({ kind, subjectId: cparId as string })),
    ];

    const problems: string[] = [];

    try {
      for (const { kind, subjectId } of targets) {
        const pdf = await renderPdf({ kind, subjectId });
        const report = checkPdfShape(kind, pdf);

        console.log(
          `  ${report.ok ? "✓" : "✗"} ${DOCUMENT_TITLE[kind]} — ` +
            `${report.paper ? `${report.paper[0]}×${report.paper[1]}mm` : "ukuran tidak terbaca"}, ` +
            `${report.pages} hlm, ${(report.bytes / 1024).toFixed(0)} KB`,
        );

        problems.push(...report.problems);
      }
    } finally {
      await closeBrowser();
    }

    expect(problems, problems.join(" · ")).toEqual([]);
  });
});

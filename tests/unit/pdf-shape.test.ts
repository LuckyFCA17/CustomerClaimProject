import { describe, expect, it } from "vitest";

import { checkPdfShape, looksLikePdf, pageCount, paperSize } from "@/lib/pdf-shape";

/**
 * Pemeriksa bentuk PDF, diuji tanpa Chromium.
 *
 * PDF palsu di bawah hanya memuat bagian yang dibaca pemeriksanya — header, `/MediaBox`,
 * dan objek halaman. Itu disengaja: yang diuji di sini pembacanya, bukan Puppeteer, dan
 * PDF sungguhan akan membuat uji ini bergantung pada hal yang tidak ada di ponsel.
 */

/** PDF palsu dengan ukuran kertas dalam titik PostScript. */
function fakePdf(widthPt: number, heightPt: number, pages = 1): Buffer {
  const objek = Array.from({ length: pages }, () => "/Type /Page\n").join("");

  return Buffer.from(`%PDF-1.4\n/MediaBox [0 0 ${widthPt} ${heightPt}]\n${objek}%%EOF`, "latin1");
}

// 1mm = 72/25.4 titik.
const mm = (value: number) => (value * 72) / 25.4;

describe("looksLikePdf", () => {
  it("menerima byte yang berawalan %PDF-", () => {
    expect(looksLikePdf(fakePdf(mm(210), mm(297)))).toBe(true);
  });

  it("menolak halaman galat yang tersimpan sebagai berkas", () => {
    // Inilah bentuk kegagalan yang paling membingungkan: berkasnya ada, ukurannya wajar,
    // dan baru ketahuan bukan PDF ketika seseorang mencoba membukanya.
    expect(looksLikePdf(Buffer.from("<!DOCTYPE html><title>500</title>", "latin1"))).toBe(false);
  });

  it("menolak berkas kosong", () => {
    expect(looksLikePdf(Buffer.alloc(0))).toBe(false);
  });
});

describe("paperSize", () => {
  it("membaca A4 tegak", () => {
    expect(paperSize(fakePdf(mm(210), mm(297)))).toEqual([210, 297]);
  });

  it("membaca A3 mendatar", () => {
    expect(paperSize(fakePdf(mm(420), mm(297)))).toEqual([420, 297]);
  });

  it("mengembalikan null bila MediaBox tidak ada", () => {
    expect(paperSize(Buffer.from("%PDF-1.4\n/Type /Page\n", "latin1"))).toBeNull();
  });
});

describe("pageCount", () => {
  it("menghitung tiap objek halaman", () => {
    expect(pageCount(fakePdf(mm(210), mm(297), 3))).toBe(3);
  });

  it("tidak ikut menghitung /Type /Pages", () => {
    // `/Pages` adalah simpul induk, bukan halaman. Tanpa pembedaan ini tiap PDF terhitung
    // satu halaman lebih banyak daripada yang sebenarnya.
    const pdf = Buffer.from("%PDF-1.4\n/Type /Pages\n/Type /Page\n", "latin1");

    expect(pageCount(pdf)).toBe(1);
  });
});

describe("checkPdfShape", () => {
  it("meloloskan CPAR A3 mendatar satu halaman", () => {
    const report = checkPdfShape("CPAR", fakePdf(mm(420), mm(297)));

    expect(report.ok).toBe(true);
    expect(report.problems).toEqual([]);
    expect(report.paper).toEqual([420, 297]);
  });

  it("menangkap CPAR yang diam-diam tercetak A4", () => {
    /*
     * Regresi yang paling mahal: ukuran kertas ditentukan `@page size` di CSS, bukan
     * argumen Puppeteer. Satu aturan CSS yang hilang mengubah A3 mendatar jadi A4 tegak,
     * dan satu-satunya gejalanya lembar yang tercetak kecil.
     */
    const report = checkPdfShape("CPAR", fakePdf(mm(210), mm(297)));

    expect(report.ok).toBe(false);
    expect(report.problems[0]).toContain("seharusnya 420×297mm");
  });

  it("menangkap CPAR yang tumbuh jadi dua halaman", () => {
    const report = checkPdfShape("CPAR", fakePdf(mm(420), mm(297), 2));

    expect(report.ok).toBe(false);
    expect(report.problems[0]).toContain("maksimal 1");
  });

  it("membiarkan dokumen lain berhalaman banyak", () => {
    // Hanya CPAR yang dibatasi; Bad News boleh panjang.
    expect(checkPdfShape("BAD_NEWS", fakePdf(mm(297), mm(210), 4)).ok).toBe(true);
  });

  it("memaafkan selisih pembulatan 1mm", () => {
    const report = checkPdfShape("QUICK_INFO", fakePdf(mm(209.6), mm(297.4)));

    expect(report.ok).toBe(true);
  });

  it("melaporkan bukan-PDF tanpa mencoba membaca ukurannya", () => {
    const report = checkPdfShape("A3", Buffer.from("<!DOCTYPE html>", "latin1"));

    expect(report.ok).toBe(false);
    expect(report.paper).toBeNull();
    expect(report.problems[0]).toContain("bukan berkas PDF");
  });
});

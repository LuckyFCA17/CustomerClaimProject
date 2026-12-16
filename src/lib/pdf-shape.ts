import type { DocumentKind } from "@/generated/prisma/enums";

/**
 * Bentuk fisik PDF yang sudah dirender: ukuran kertas dan jumlah halaman.
 *
 * Dipisahkan dari `lib/pdf.ts` karena ia **murni** — ia membaca byte PDF, tidak menyentuh
 * Chromium maupun basis data. Itu membuatnya dapat diuji tanpa keduanya, dan dipakai dua
 * pemanggil yang tidak boleh berbeda pendapat: `scripts/pdf-check.mts` yang dijalankan
 * orang, dan uji terima E2E yang dijalankan mesin.
 *
 * Dua hal yang diperiksa, dan keduanya pernah salah tanpa memberi tanda:
 *
 *  · **ukuran kertas**, yang ditentukan `@page size` di CSS — bukan argumen `format`
 *    Puppeteer, karena `preferCSSPageSize: true` membuat CSS yang menang. Satu aturan CSS
 *    yang hilang mengubah CPAR dari A3 mendatar menjadi A4 tegak, dan satu-satunya
 *    gejalanya lembar yang tercetak kecil;
 *  · **jumlah halaman**, untuk lembar yang memang harus muat sekian.
 */

/** Ukuran yang seharusnya, dalam milimeter. */
export const EXPECTED_PAPER: Record<DocumentKind, readonly [number, number]> = {
  BAD_NEWS: [297, 210],
  QUICK_INFO: [210, 297],
  CPAR: [420, 297],
  MONITORING: [210, 297],
  A3: [210, 297],
};

/**
 * Jumlah halaman maksimum, untuk dokumen yang memang harus muat sekian.
 *
 * CPAR harus satu halaman: lembar yang terbagi dua tidak dapat ditempel berdampingan saat
 * review, dan bagian yang paling sering dibandingkan — root cause dengan countermeasure-nya
 * — justru yang terpisah. Isinya dipadatkan untuk itu, dan ruang sisanya tipis; tanpa
 * pemeriksaan ini satu baris tambahan akan diam-diam mengembalikannya menjadi dua halaman.
 */
export const MAX_PAGES: Partial<Record<DocumentKind, number>> = {
  CPAR: 1,
};

/**
 * Toleransi 1mm.
 *
 * Konversi titik PostScript ke milimeter membulatkan, jadi A4 dapat terbaca 209 atau 211
 * tanpa ada yang salah. Yang hendak ditangkap pemeriksaan ini selisih puluhan milimeter —
 * A4 yang menyamar sebagai A3 — bukan selisih pembulatan.
 */
const TOLERANCE_MM = 1;

/** Jumlah halaman, dihitung dari objek `/Type /Page` pada berkas PDF. */
export function pageCount(pdf: Buffer): number {
  return (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
}

/** Ukuran halaman pertama dalam milimeter, dibaca dari `/MediaBox`. */
export function paperSize(pdf: Buffer): readonly [number, number] | null {
  const match = /\/MediaBox\s*\[([^\]]+)\]/.exec(pdf.toString("latin1"));
  if (!match) return null;

  const points = match[1].trim().split(/\s+/).map(Number);
  if (points.length !== 4 || points.some((value) => !Number.isFinite(value))) return null;

  const toMm = (value: number) => Math.round((value / 72) * 25.4);

  return [toMm(points[2] - points[0]), toMm(points[3] - points[1])];
}

/** Apakah byte-nya benar-benar PDF, bukan halaman galat yang tersimpan sebagai berkas. */
export function looksLikePdf(pdf: Buffer): boolean {
  return pdf.byteLength > 0 && pdf.subarray(0, 5).toString("latin1") === "%PDF-";
}

export interface PdfShapeReport {
  readonly ok: boolean;
  readonly paper: readonly [number, number] | null;
  readonly pages: number;
  readonly bytes: number;
  /** Kosong bila lolos; tiap entri satu kalimat yang dapat dicetak apa adanya. */
  readonly problems: readonly string[];
}

/** Memeriksa satu PDF terhadap ukuran dan jumlah halaman yang seharusnya. */
export function checkPdfShape(kind: DocumentKind, pdf: Buffer): PdfShapeReport {
  const problems: string[] = [];

  if (!looksLikePdf(pdf)) {
    problems.push(`${kind} bukan berkas PDF (${pdf.byteLength} byte)`);

    return { ok: false, paper: null, pages: 0, bytes: pdf.byteLength, problems };
  }

  const paper = paperSize(pdf);
  const [wantW, wantH] = EXPECTED_PAPER[kind];

  if (
    paper === null ||
    Math.abs(paper[0] - wantW) > TOLERANCE_MM ||
    Math.abs(paper[1] - wantH) > TOLERANCE_MM
  ) {
    const actual = paper ? `${paper[0]}×${paper[1]}mm` : "tidak terbaca";
    problems.push(`${kind} tercetak ${actual}, seharusnya ${wantW}×${wantH}mm`);
  }

  const pages = pageCount(pdf);
  const maxPages = MAX_PAGES[kind];

  if (maxPages !== undefined && pages > maxPages) {
    problems.push(`${kind} tercetak ${pages} halaman, maksimal ${maxPages}`);
  }

  return { ok: problems.length === 0, paper, pages, bytes: pdf.byteLength, problems };
}

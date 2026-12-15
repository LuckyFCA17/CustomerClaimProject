import { z } from "zod";

import { CparSectionKey, ResponsibilityType, RoleCode, VerificationDecision } from "@/generated/prisma/enums";

/**
 * Skema Modul 2 (§6): dua jalur yang saling eksklusif dari klaim yang sudah terbit.
 *
 * Keduanya memakai skema yang sama di peramban dan di server action; yang mengikat
 * adalah pemeriksaan di server.
 */

const trimmed = (max: number) => z.string().trim().max(max, `Maksimal ${max} karakter.`);

/** Jalur Follow Up — menerbitkan CPAR. */
export const followUpSchema = z
  .object({
    responsibilityType: z.enum(ResponsibilityType, { message: "Pilih jenis penanggung jawab." }),
    responsibleDeptId: z.string().min(1, "Pilih departemen penanggung jawab."),
    /** Departemen tambahan pada tipe CFT; Main Responsible Department tidak diulang di sini. */
    cftMemberDeptIds: z.array(z.string().min(1)).default([]),
    /**
     * Orang yang ditunjuk mengisi kapasitas User Dept. Head pada rantai verifikasi.
     *
     * Wajib, dan tidak boleh disimpulkan dari role: departemen yang tidak punya pemegang
     * role USER_HEAD akan menghasilkan CPAR yang mustahil diselesaikan. Keanggotaannya di
     * Main Responsible Department diperiksa di server, bukan di sini.
     */
    userHeadVerifierId: z.string().min(1, "Tunjuk User Dept. Head untuk verifikasi CPAR."),
    initialDocumentIds: z
      .array(z.string().min(1))
      .min(1, "Pilih minimal satu dokumen yang diminta."),
    dueDate: z.preprocess(
      (value) => (value === "" || value === null ? undefined : value),
      z.coerce.date({ message: "Tenggat wajib diisi." }),
    ),
    note: trimmed(1000).optional().or(z.literal("")),
  })
  .superRefine((value, ctx) => {
    if (value.responsibilityType === "CFT" && value.cftMemberDeptIds.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["cftMemberDeptIds"],
        message:
          "CFT memerlukan minimal satu departemen anggota selain Main Responsible Department.",
      });
    }

    if (value.cftMemberDeptIds.includes(value.responsibleDeptId)) {
      ctx.addIssue({
        code: "custom",
        path: ["cftMemberDeptIds"],
        message:
          "Main Responsible Department sudah menjadi penanggung jawab; tidak perlu dipilih lagi sebagai anggota.",
      });
    }

    if (new Set(value.cftMemberDeptIds).size !== value.cftMemberDeptIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["cftMemberDeptIds"],
        message: "Ada departemen yang terpilih dua kali.",
      });
    }
  });

export type FollowUpInput = z.infer<typeof followUpSchema>;

/**
 * Jalur Ignore — menutup klaim tanpa CPAR.
 *
 * Alasan minimal 30 karakter (§6 Modul 2) bukan sekadar batas angka: klaim yang ditutup
 * tanpa countermeasure harus meninggalkan penjelasan yang dapat dibaca auditor setahun
 * kemudian, bukan satu kata seperti "duplikat".
 */
export const IGNORE_REASON_MIN = 30;

export const ignoreSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(IGNORE_REASON_MIN, `Jelaskan alasannya, minimal ${IGNORE_REASON_MIN} karakter.`)
    .max(4000, "Maksimal 4000 karakter."),
  /** Konfirmasi tambahan untuk klaim Official dan Non-Official (asumsi A-02). */
  acknowledged: z.boolean().optional(),
});

export type IgnoreInput = z.infer<typeof ignoreSchema>;

/**
 * Pembatalan CPAR. Wewenang dan akibatnya: docs/adr/0005-wewenang-pembatalan-cpar-bertingkat.md.
 *
 * Alasan wajib dengan batas yang sama seperti Ignore, dan karena sebab yang sama: nomor
 * CPAR tidak pernah dipakai ulang, jadi pembatalan meninggalkan lubang permanen pada
 * urutan nomor. Orang yang menemukan lubang itu setahun kemudian hanya punya kalimat ini
 * untuk tahu apa yang terjadi — "salah" tidak cukup.
 *
 * Konfirmasi terpisah tidak diminta: tahap yang membolehkan pembatalan sudah dibatasi
 * sampai sebelum ada satu pun keputusan verifikasi, dan yang hilang paling jauh adalah
 * isian yang belum dikirim. Yang menahan kekeliruan di sini adalah wewenang bertingkat,
 * bukan satu kotak centang tambahan.
 */
export const CANCEL_REASON_MIN = 30;

export const cancelCparSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(CANCEL_REASON_MIN, `Jelaskan alasannya, minimal ${CANCEL_REASON_MIN} karakter.`)
    .max(4000, "Maksimal 4000 karakter."),
});

export type CancelCparInput = z.infer<typeof cancelCparSchema>;

// ─────────────────────── Modul 3: pengisian & verifikasi ───────────────────────

/**
 * Satu section CPAR (§6 Modul 3).
 *
 * Isi kosong ditolak di sini, bukan dibiarkan tersimpan lalu ketahuan saat submit final:
 * section yang "tersimpan tapi kosong" akan tampil Terisi di daftar dan menyesatkan
 * orang berikutnya yang membuka CPAR.
 */
export const SECTION_CONTENT_MIN = 10;

export const cparSectionSchema = z.object({
  key: z.enum(CparSectionKey, { message: "Section tidak dikenal." }),
  content: z
    .string()
    .trim()
    .min(SECTION_CONTENT_MIN, `Tulis isinya, minimal ${SECTION_CONTENT_MIN} karakter.`)
    .max(8000, "Maksimal 8000 karakter."),
});

export type CparSectionInput = z.infer<typeof cparSectionSchema>;

/**
 * Other Supporting Evidence — berkas pendukung dengan nama yang ditentukan pengunggahnya.
 *
 * Namanya wajib, dan sengaja bukan nama berkas aslinya: yang keluar dari kamera atau
 * pemindai bernama IMG_20260114.jpg atau Scan_0003.pdf, dan nama seperti itu tidak
 * memberi tahu pembaca CPAR isinya apa. Pada daftar berisi lima berkas, nama asli berarti
 * semuanya harus dibuka satu per satu untuk tahu mana yang dicari.
 *
 * Yang ditentukan di sini judul yang dibaca orang, bukan penggantian nama di penyimpanan:
 * berkasnya tetap tersimpan dengan nama aslinya, dan nama itu tetap ikut tampil — sehingga
 * berkas yang diunduh masih dapat dicocokkan dengan barisnya.
 */
export const EVIDENCE_NAME_MIN = 3;

export const otherEvidenceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(EVIDENCE_NAME_MIN, `Beri nama berkasnya, minimal ${EVIDENCE_NAME_MIN} karakter.`)
    .max(120, "Maksimal 120 karakter."),
});

export type OtherEvidenceInput = z.infer<typeof otherEvidenceSchema>;

/**
 * Keputusan verifikasi (§5, §6 Modul 3).
 *
 * Komentar wajib pada REVISE: siklus berikutnya dibuka untuk orang lain, dan mereka
 * hanya punya komentar ini untuk tahu apa yang harus diperbaiki.
 */
export const VERIFY_COMMENT_MIN = 15;

export const verifySchema = z
  .object({
    decision: z.enum(VerificationDecision, { message: "Pilih keputusan verifikasi." }),
    comment: z.string().trim().max(4000, "Maksimal 4000 karakter.").optional().or(z.literal("")),
    /** Section yang ditandai bermasalah; opsional, tetapi sangat membantu pengisi. */
    targetSections: z.array(z.enum(CparSectionKey)).default([]),
    /**
     * Kapasitas yang dipakai memutuskan.
     *
     * Dikirim klien karena satu orang dapat memegang dua kapasitas pada CPAR yang sama —
     * QA Dept. Head yang sekaligus ditunjuk sebagai User Dept. Head. Server tidak
     * memercayainya: nilainya harus termasuk kapasitas yang benar-benar dipegang
     * pengirim, dan itu diperiksa ulang di server action.
     */
    capacity: z.enum(RoleCode, { message: "Kapasitas verifikasi tidak dikenal." }),
  })
  .superRefine((value, ctx) => {
    if (value.decision !== "REVISE") return;

    if ((value.comment ?? "").trim().length < VERIFY_COMMENT_MIN) {
      ctx.addIssue({
        code: "custom",
        path: ["comment"],
        message: `Sebutkan apa yang harus diperbaiki, minimal ${VERIFY_COMMENT_MIN} karakter.`,
      });
    }
  });

export type VerifyInput = z.infer<typeof verifySchema>;

/** Bentuk nilai form Follow Up; semuanya string atau array string seperti yang dikirim input. */
export interface FollowUpFormValues {
  responsibilityType: string;
  responsibleDeptId: string;
  cftMemberDeptIds: string[];
  userHeadVerifierId: string;
  initialDocumentIds: string[];
  dueDate: string;
  note: string;
}

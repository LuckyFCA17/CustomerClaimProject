import { describe, expect, it } from "vitest";

import type { ClaimStatus, CparStatus } from "@/generated/prisma/enums";
import { CPAR_PHASE_CLAIM_STATUSES, CPAR_STAGE_CLAIM_STATUS } from "@/lib/cpar-stage";
import type { DbTransaction } from "@/lib/db";
import { can, type Actor, type ClaimContext } from "@/lib/permissions";
import { CANCEL_REASON_MIN, cancelCparSchema } from "@/schemas/cpar";
import { syncClaimStatus } from "@/server/claim-status";

/**
 * Pembatalan CPAR (Q6, Q8, Q9).
 *
 * Yang diuji di sini dua hal yang tidak dapat dibaca dari kode tanpa menjalankannya:
 * wewenang yang **menyempit** seiring tahap, dan status klaim yang bergerak **mundur**
 * keluar dari fase CPAR. Keduanya melawan arah bawaan portal ini — hak biasanya tetap
 * sepanjang satu rentang status, dan status klaim biasanya hanya maju.
 */

const qa: Actor = { id: "u-qa", roles: ["QA"], departmentId: "d-qa" };
const qaHead: Actor = { id: "u-head", roles: ["QA_HEAD"], departmentId: "d-qa" };
const admin: Actor = { id: "u-admin", roles: ["ADMIN"], departmentId: "d-it" };
const deptHead: Actor = { id: "u-prd", roles: ["USER_HEAD"], departmentId: "d-prd" };

/** Konteks untuk aksi atas satu CPAR, seperti `cancelCpar` membangunnya. */
function contextFor(stage: CparStatus, claimStatus: ClaimStatus = "CPAR_ISSUED"): ClaimContext {
  return {
    status: claimStatus,
    gateStatus: CPAR_STAGE_CLAIM_STATUS[stage],
    createdById: qa.id,
    cpars: [{ id: "c-1", responsibleDeptId: "d-prd", cftMemberDeptIds: [] }],
  };
}

describe("wewenang pembatalan bertingkat (Q8)", () => {
  it("QA boleh membatalkan CPAR yang belum disentuh", () => {
    expect(can(qa, "cpar.cancel", contextFor("ISSUED"))).toBe(true);
  });

  it("QA tidak boleh membatalkan begitu pengisian berjalan", () => {
    // Inilah bedanya dengan aksi lain: rentangnya mengerut per role, bukan per aksi.
    expect(can(qa, "cpar.cancel", contextFor("IN_PROGRESS"))).toBe(false);
    expect(can(qa, "cpar.cancel", contextFor("REVISION"))).toBe(false);
  });

  it("QA Dept. Head boleh membatalkan di ketiga tahap sebelum verifikasi", () => {
    for (const stage of ["ISSUED", "IN_PROGRESS", "REVISION"] as const) {
      expect(can(qaHead, "cpar.cancel", contextFor(stage)), stage).toBe(true);
    }
  });

  it("tertutup untuk siapa pun sejak CPAR masuk verifikasi", () => {
    for (const stage of ["UNDER_VERIFICATION", "APPROVED", "MONITORING", "CLOSED"] as const) {
      for (const actor of [qa, qaHead, admin, deptHead]) {
        expect(can(actor, "cpar.cancel", contextFor(stage)), `${actor.roles[0]} @ ${stage}`).toBe(
          false,
        );
      }
    }
  });

  it("ADMIN tidak pernah boleh membatalkan, sejalan dengan asumsi A-06", () => {
    for (const stage of ["ISSUED", "IN_PROGRESS", "REVISION"] as const) {
      expect(can(admin, "cpar.cancel", contextFor(stage)), stage).toBe(false);
    }
  });

  it("dinilai atas tahap CPAR itu sendiri, bukan status klaim yang tertinggal", () => {
    /*
     * Klaim dengan CPAR A di REVISION dan CPAR B di ISSUED berstatus CPAR_ISSUED. Tanpa
     * gerbang per CPAR, QA akan lolos membatalkan CPAR A — padahal departemennya sudah
     * mengisi lembar itu dan Q8 menutup pintunya sejak pengisian berjalan.
     */
    const touchingRevision = contextFor("REVISION", "CPAR_ISSUED");

    expect(touchingRevision.status).toBe("CPAR_ISSUED");
    expect(can(qa, "cpar.cancel", touchingRevision)).toBe(false);
    expect(can(qaHead, "cpar.cancel", touchingRevision)).toBe(true);
  });
});

describe("alasan pembatalan wajib", () => {
  it("menolak alasan yang terlalu pendek", () => {
    const result = cancelCparSchema.safeParse({ reason: "salah" });

    expect(result.success).toBe(false);
  });

  it("menolak alasan yang hanya berisi spasi", () => {
    const result = cancelCparSchema.safeParse({ reason: " ".repeat(CANCEL_REASON_MIN + 10) });

    expect(result.success).toBe(false);
  });

  it("menerima alasan yang menjelaskan", () => {
    const reason =
      "CPAR salah alamat: akar masalahnya pada proses di Warehouse, bukan Production.";
    const result = cancelCparSchema.safeParse({ reason });

    expect(result.success).toBe(true);
    expect(result.success && result.data.reason).toBe(reason);
  });
});

/**
 * `tx` tiruan seminimal yang dipakai `syncClaimStatus`: satu klaim, daftar CPAR yang
 * **masih hidup**, dan pencatat update. Pembatalan di produksi membuat `cpar.findMany`
 * mengembalikan lebih sedikit baris — di sini keadaan itu diberikan langsung.
 */
function fakeTx(claim: { status: ClaimStatus } | null, cpars: readonly { status: CparStatus }[]) {
  const updates: { status: ClaimStatus; closedAt: Date | null }[] = [];

  const tx = {
    claim: {
      findUnique: async () => (claim ? { ...claim, closedAt: null } : null),
      update: async ({ data }: { data: { status: ClaimStatus; closedAt: Date | null } }) => {
        updates.push(data);
        return data;
      },
    },
    cpar: {
      findMany: async () => cpars.map((cpar) => ({ ...cpar, closedAt: null })),
    },
  };

  return { tx: tx as unknown as DbTransaction, updates };
}

describe("klaim kembali ke PUBLISHED saat CPAR terakhir dibatalkan (Q6)", () => {
  it("mengembalikan PUBLISHED dan menuliskannya", async () => {
    const { tx, updates } = fakeTx({ status: "CPAR_IN_PROGRESS" }, []);

    await expect(syncClaimStatus(tx, "k-1")).resolves.toBe("PUBLISHED");
    expect(updates).toEqual([{ status: "PUBLISHED", closedAt: null }]);
  });

  it("melepas closedAt pada klaim yang sudah sempat tertutup", async () => {
    const { tx, updates } = fakeTx({ status: "VERIFIED_CLOSED" }, []);

    await expect(syncClaimStatus(tx, "k-1")).resolves.toBe("PUBLISHED");
    expect(updates[0]?.closedAt).toBeNull();
  });

  it("berlaku dari setiap status fase CPAR", async () => {
    for (const status of CPAR_PHASE_CLAIM_STATUSES) {
      const { tx } = fakeTx({ status }, []);

      await expect(syncClaimStatus(tx, "k-1"), status).resolves.toBe("PUBLISHED");
    }
  });

  it("tidak menyentuh klaim yang memang belum pernah punya CPAR", async () => {
    // DRAFT, review, revisi, terbit, dan IGNORED sama-sama tidak punya CPAR. Tanpa syarat
    // status, pembatalan akan menarik draft orang lain ke PUBLISHED.
    for (const status of [
      "DRAFT",
      "PENDING_QA_HEAD_REVIEW",
      "REVISION_REQUESTED",
      "PUBLISHED",
      "IGNORED",
    ] as const) {
      const { tx, updates } = fakeTx({ status }, []);

      await expect(syncClaimStatus(tx, "k-1"), status).resolves.toBeNull();
      expect(updates, status).toEqual([]);
    }
  });

  it("tetap memakai CPAR yang tersisa bila pembatalan bukan yang terakhir", async () => {
    const { tx, updates } = fakeTx({ status: "CPAR_ISSUED" }, [{ status: "APPROVED" }]);

    await expect(syncClaimStatus(tx, "k-1")).resolves.toBe("CPAR_APPROVED");
    expect(updates).toEqual([{ status: "CPAR_APPROVED", closedAt: null }]);
  });
});

describe("himpunan status fase CPAR", () => {
  it("persis bayangan pemetaan tahap CPAR, bukan daftar yang disalin", () => {
    expect([...CPAR_PHASE_CLAIM_STATUSES].sort()).toEqual(
      [...new Set(Object.values(CPAR_STAGE_CLAIM_STATUS))].sort(),
    );
  });

  it("tidak memuat PUBLISHED — kalau memuat, pembatalan akan menulis ulang terus-menerus", () => {
    expect(CPAR_PHASE_CLAIM_STATUSES.has("PUBLISHED")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { CPAR_STAGE_CLAIM_STATUS, claimStatusFor } from "@/lib/cpar-stage";
import { can, type Actor, type ClaimContext } from "@/lib/permissions";

import type { CparStatus } from "@/generated/prisma/enums";

/**
 * Regresi untuk kebuntuan verifikasi (docs/adr/0001-gate-status-dari-tahap-cpar.md).
 *
 * Sebelum `gateStatus`, matriks izin dan tabel transisi sama-sama menilai status klaim —
 * yang sejak satu klaim dapat memiliki beberapa CPAR melaporkan CPAR **paling tertinggal**.
 * Akibatnya satu CPAR yang belum disentuh mengunci seluruh CPAR lain di klaim yang sama.
 *
 * Ketiga `it` pertama di bawah ini gagal pada kode sebelum perubahan.
 */

const qa: Actor = { id: "u-qa", roles: ["QA"], departmentId: "d-qa" };
const qaHead: Actor = { id: "u-head", roles: ["QA_HEAD"], departmentId: "d-qa" };

/**
 * Konteks untuk aksi atas SATU CPAR, dibangun persis seperti `toContext` di
 * `actions/cpar-filling.ts`: status klaim adalah agregat seluruh CPAR, sedangkan
 * gerbangnya tahap CPAR yang sedang disentuh.
 */
function contextFor(allStages: readonly CparStatus[], touched: CparStatus): ClaimContext {
  return {
    status: claimStatusFor(allStages)!,
    gateStatus: CPAR_STAGE_CLAIM_STATUS[touched],
    createdById: qa.id,
    cpars: [{ id: "c-touched", responsibleDeptId: "d-prd", cftMemberDeptIds: [] }],
  };
}

describe("satu CPAR tidak lagi mengunci CPAR lain", () => {
  it("CPAR siap verifikasi dapat diverifikasi walau CPAR lain masih ISSUED", () => {
    const context = contextFor(["UNDER_VERIFICATION", "ISSUED"], "UNDER_VERIFICATION");

    // Agregatnya memang tertinggal — itu benar, dan bukan yang dinilai.
    expect(context.status).toBe("CPAR_ISSUED");
    expect(can(qaHead, "cpar.verify", context)).toBe(true);
  });

  it("CPAR yang sedang diisi dapat dikirim final walau CPAR lain masih ISSUED", () => {
    const context = contextFor(["IN_PROGRESS", "ISSUED"], "IN_PROGRESS");

    expect(context.status).toBe("CPAR_ISSUED");
    expect(can(qa, "cpar.submitFinal", context)).toBe(true);
  });

  it("pemantauan CPAR yang disetujui dapat dimulai walau CPAR lain masih ISSUED", () => {
    const context = contextFor(["APPROVED", "ISSUED"], "APPROVED");

    expect(context.status).toBe("CPAR_ISSUED");
    expect(can(qa, "monitoring.start", context)).toBe(true);
  });
});

describe("arah sebaliknya ikut tertutup", () => {
  it("CPAR yang sudah disetujui tidak dapat dikirim final lagi", () => {
    // Agregat CPAR_IN_PROGRESS dulu meloloskan ini, karena status CPAR-nya sendiri
    // tidak pernah diperiksa — CPAR yang sudah disetujui mundur ke verifikasi.
    const context = contextFor(["IN_PROGRESS", "APPROVED"], "APPROVED");

    expect(context.status).toBe("CPAR_IN_PROGRESS");
    expect(can(qa, "cpar.submitFinal", context)).toBe(false);
  });

  it("CPAR yang belum dikirim tidak dapat diverifikasi", () => {
    const context = contextFor(["IN_PROGRESS", "UNDER_VERIFICATION"], "IN_PROGRESS");

    expect(can(qaHead, "cpar.verify", context)).toBe(false);
  });
});

describe("aksi berlingkup klaim tetap menilai status klaim", () => {
  it("gateStatus sama dengan status pada konteks tingkat klaim", () => {
    // Pembangun tingkat klaim menyetel keduanya sama; aksi claim.* karenanya tidak
    // berubah perilakunya sama sekali oleh perubahan ini.
    const context: ClaimContext = {
      status: "PUBLISHED",
      gateStatus: "PUBLISHED",
      createdById: qa.id,
      cpars: [],
    };

    expect(can(qa, "claim.followUp", context)).toBe(true);
    expect(can(qa, "claim.ignore", context)).toBe(true);
  });
});

"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { Claim } from "@/generated/prisma/client";
import { assertTransition } from "@/lib/claim-state";
import { endOfWorkingDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { readRequestContext, writeAuditLog } from "@/lib/audit";
import { NotFoundError, ValidationError } from "@/lib/errors";
import {
  ACTION_ITEM_ENTITY,
  INITIAL_DOCUMENT_ENTITY,
  isActionPlanSection,
  OTHER_EVIDENCE_ENTITY,
} from "@/lib/cpar";
import { CPAR_STAGE_CLAIM_STATUS } from "@/lib/cpar-stage";
import { nextCparNo } from "@/lib/numbering";
import { assertCan, type ClaimContext } from "@/lib/permissions";
import { requireActor } from "@/lib/session";
import { claimFolder, saveUpload, storage } from "@/lib/storage";
import { itemIds, readActionPlan } from "@/schemas/action-plan";
import { cancelCparSchema, followUpSchema, ignoreSchema } from "@/schemas/cpar";
import {
  notifyClaimIgnored,
  notifyCparCancelled,
  notifyCparIssued,
} from "@/server/claim-notifications";
import { syncClaimStatus } from "@/server/claim-status";

/**
 * Server action Modul 2 (§6).
 *
 * Dua jalur dari klaim yang sudah terbit, dan keduanya menutup satu sama lain: begitu
 * CPAR terbit klaim tidak bisa lagi di-ignore, dan sebaliknya. Yang menjamin itu adalah
 * state machine, bukan tombol yang disembunyikan.
 */

export interface ActionResult {
  readonly ok: boolean;
  readonly message?: string;
  readonly fieldErrors?: Record<string, string[]>;
}

type ClaimWithCpar = Claim & {
  cpars: { id: string; responsibleDeptId: string; cftMembers: { departmentId: string }[] }[];
};

function toContext(claim: ClaimWithCpar): ClaimContext {
  return {
    status: claim.status,
    // Konteks tingkat klaim: gerbangnya status klaim itu sendiri.
    gateStatus: claim.status,
    createdById: claim.createdById,
    cpars: claim.cpars.map((cpar) => ({
      id: cpar.id,
      responsibleDeptId: cpar.responsibleDeptId,
      cftMemberDeptIds: cpar.cftMembers.map((member) => member.departmentId),
    })),
  };
}

async function loadClaim(claimId: string): Promise<ClaimWithCpar> {
  const claim = await db.claim.findUnique({
    where: { id: claimId },
    include: { cpars: { select: { id: true, responsibleDeptId: true, cftMembers: true } } },
  });

  if (!claim) throw new NotFoundError("Klaim tidak ditemukan.");

  return claim;
}

function failure(error: unknown): ActionResult {
  if (error instanceof Error && "httpStatus" in error) {
    return { ok: false, message: error.message };
  }

  throw error;
}

function flattenZodErrors(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_form";
    (fieldErrors[key] ??= []).push(issue.message);
  }

  return fieldErrors;
}

// ─────────────────────── Jalur Follow Up ───────────────────────

export async function followUpClaim(claimId: string, input: unknown): Promise<ActionResult> {
  try {
    const actor = await requireActor();
    const claim = await loadClaim(claimId);
    const context = toContext(claim);

    assertCan(actor, "claim.followUp", context);

    /*
     * Pemeriksaan transisi hanya berlaku bagi CPAR **pertama**.
     *
     * Menerbitkan CPAR berikutnya bukan perpindahan status klaim: ia membuat benda baru
     * di bawah klaim yang sudah berjalan, dan status klaimnya dihitung ulang sesudahnya
     * dari seluruh CPAR-nya. Menjalankan `assertTransition` di sini akan menolak CPAR
     * kedua hanya karena klaimnya kebetulan sudah CPAR_IN_PROGRESS — padahal justru
     * itulah keadaan yang membuat orang membutuhkannya.
     */
    if (claim.cpars.length === 0) {
      assertTransition(claim.status, "CPAR_ISSUED", actor.roles);
    }

    const parsed = followUpSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: "Periksa kembali isian penetapan penanggung jawab.",
        fieldErrors: flattenZodErrors(parsed.error),
      };
    }

    const {
      responsibilityType,
      responsibleDeptId,
      cftMemberDeptIds,
      initialDocumentIds,
      userHeadVerifierId,
      note,
    } = parsed.data;

    // Input tanggal hanya mengirim Y-M-D, sehingga tenggat akan tersimpan pukul 00:00 UTC
    // alias 07:00 WIB — lewat tenggat sejak pagi hari H. Dinormalkan ke akhir jam kerja.
    const dueDate = endOfWorkingDay(parsed.data.dueDate);

    if (dueDate.getTime() < Date.now()) {
      return {
        ok: false,
        message: "Tenggat sudah lewat.",
        fieldErrors: { dueDate: ["Pilih tanggal hari ini atau sesudahnya."] },
      };
    }

    // Departemen dan dokumen berasal dari kiriman klien, jadi keberadaannya diperiksa
    // di sini — bukan diserahkan kepada galat foreign key yang pesannya tidak terbaca.
    const departmentIds = [responsibleDeptId, ...cftMemberDeptIds];
    const departments = await db.department.findMany({
      where: { id: { in: departmentIds }, isActive: true },
      select: { id: true },
    });

    if (departments.length !== new Set(departmentIds).size) {
      throw new ValidationError("Ada departemen yang tidak dikenal atau sudah nonaktif.");
    }

    // Yang ditunjuk harus benar-benar anggota aktif Main Responsible Department. Tanpa
    // pemeriksaan ini siapa pun dapat ditunjuk lewat panggilan langsung ke server action,
    // dan hak verifikasi User Dept. Head berpindah ke luar departemen yang menanggung.
    const designated = await db.user.findFirst({
      where: { id: userHeadVerifierId, isActive: true, departmentId: responsibleDeptId },
      select: { id: true },
    });

    if (!designated) {
      return {
        ok: false,
        message: "Periksa kembali isian penetapan penanggung jawab.",
        fieldErrors: {
          userHeadVerifierId: [
            "Orang ini bukan anggota aktif Main Responsible Department yang dipilih.",
          ],
        },
      };
    }

    const documents = await db.initialDocument.findMany({
      where: { id: { in: initialDocumentIds }, isActive: true },
      select: { id: true },
    });

    if (documents.length !== new Set(initialDocumentIds).size) {
      throw new ValidationError("Ada dokumen yang tidak dikenal atau sudah nonaktif.");
    }

    const requestContext = await readRequestContext();
    const issuedAt = new Date();

    const { cparNo, cparId } = await db.$transaction(async (tx) => {
      const number = await nextCparNo(tx, issuedAt);

      const cpar = await tx.cpar.create({
        data: {
          claimId,
          cparNo: number,
          responsibilityType,
          responsibleDeptId,
          userHeadVerifierId,
          dueDate,
          issuedAt,
          cftMembers: {
            create: cftMemberDeptIds.map((departmentId) => ({ departmentId })),
          },
          initialDocuments: {
            create: initialDocumentIds.map((initialDocumentId) => ({ initialDocumentId })),
          },
          // Ketujuh section dibuat kosong sejak awal agar hak isi per role dapat
          // dievaluasi tanpa menunggu seseorang menyentuhnya lebih dulu.
          sections: {
            create: [
              { key: "PROBLEM_DESCRIPTION" },
              { key: "TEMPORARY_ACTION" },
              { key: "PROCESS_FLOW" },
              { key: "ROOT_CAUSE_OCCURRENCE" },
              { key: "ROOT_CAUSE_OUTFLOW" },
              { key: "PERMANENT_COUNTERMEASURE" },
              { key: "STANDARDIZATION_HORIZONTAL" },
            ],
          },
        },
      });

      // Status klaim tidak disetel di sini melainkan dihitung dari seluruh CPAR-nya:
      // CPAR baru yang masih ISSUED membuat klaim kembali ke tahap paling tertinggal,
      // termasuk ketika klaimnya sudah sempat tertutup.
      const claimStatus = await syncClaimStatus(tx, claimId);

      await writeAuditLog(
        tx,
        {
          actorId: actor.id,
          entityType: "Cpar",
          entityId: cpar.id,
          claimId,
          action: "claim.followUp",
          fromStatus: claim.status,
          toStatus: claimStatus,
          payloadDiff: {
            cparNo: number,
            responsibilityType,
            dueDate: dueDate.toISOString(),
            cftMembers: cftMemberDeptIds.length,
            initialDocuments: initialDocumentIds.length,
            ...(note ? { comment: note } : {}),
          },
        },
        requestContext,
      );

      return { cparNo: number, cparId: cpar.id };
    });

    after(async () => {
      await notifyCparIssued(cparId, {
        id: actor.id,
        name: actor.name,
        jobTitle: actor.jobTitle,
      });
    });

    revalidatePath("/claims");
    revalidatePath(`/claims/${claimId}`);

    return { ok: true, message: `${cparNo} diterbitkan ke departemen penanggung jawab.` };
  } catch (error) {
    return failure(error);
  }
}

// ─────────────────────── Jalur Ignore ───────────────────────

export async function ignoreClaim(claimId: string, input: unknown): Promise<ActionResult> {
  try {
    const actor = await requireActor();
    const claim = await loadClaim(claimId);
    const context = toContext(claim);

    assertCan(actor, "claim.ignore", context);
    assertTransition(claim.status, "IGNORED", actor.roles);

    const parsed = ignoreSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: "Alasan penutupan belum memadai.",
        fieldErrors: flattenZodErrors(parsed.error),
      };
    }

    // Klaim Official dan Non-Official boleh ditutup tanpa CPAR, tapi memerlukan
    // konfirmasi kedua supaya tidak terjadi karena salah klik (asumsi A-02).
    if (claim.type !== "INFORMATION_ONLY" && !parsed.data.acknowledged) {
      return {
        ok: false,
        message:
          "Klaim ini bukan Information Only. Centang konfirmasi bahwa klaim ditutup tanpa CPAR.",
        fieldErrors: { acknowledged: ["Konfirmasi diperlukan."] },
      };
    }

    const evidenceCount = await db.attachment.count({
      where: { entityType: "ClaimIgnoration", entityId: claimId },
    });

    if (evidenceCount < 1) {
      return {
        ok: false,
        message: "Unggah minimal satu evidence sebelum menutup klaim.",
        fieldErrors: { evidence: ["Minimal satu berkas."] },
      };
    }

    const requestContext = await readRequestContext();
    const ignoredAt = new Date();
    const reason = parsed.data.reason.trim();

    await db.$transaction(async (tx) => {
      await tx.claim.update({
        where: { id: claimId },
        data: {
          status: "IGNORED",
          ignorationReason: reason,
          ignoredAt,
          ignoredById: actor.id,
          closedAt: ignoredAt,
        },
      });

      await writeAuditLog(
        tx,
        {
          actorId: actor.id,
          entityType: "Claim",
          entityId: claimId,
          claimId,
          action: "claim.ignore",
          fromStatus: claim.status,
          toStatus: "IGNORED",
          payloadDiff: { comment: reason, evidence: evidenceCount },
        },
        requestContext,
      );
    });

    after(async () => {
      await notifyClaimIgnored(
        claimId,
        { id: actor.id, name: actor.name, jobTitle: actor.jobTitle },
        reason,
      );
    });

    revalidatePath("/claims");
    revalidatePath(`/claims/${claimId}`);

    return { ok: true, message: "Klaim ditutup sebagai Ignored." };
  } catch (error) {
    return failure(error);
  }
}

// ─────────────────────── Evidence penutupan ───────────────────────

export async function uploadIgnorationEvidence(formData: FormData): Promise<ActionResult> {
  try {
    const actor = await requireActor();

    const claimId = String(formData.get("claimId") ?? "");
    const caption = String(formData.get("caption") ?? "").trim();
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      throw new ValidationError("Pilih berkas yang akan diunggah.");
    }

    const claim = await loadClaim(claimId);
    assertCan(actor, "claim.ignore", toContext(claim));

    const saved = await saveUpload({
      file,
      folder: claimFolder(claim.claimNo, claim.id),
      entityType: "ClaimIgnoration",
    });

    await db.attachment.create({
      data: {
        entityType: "ClaimIgnoration",
        entityId: claimId,
        claimId,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        size: saved.size,
        path: saved.path,
        caption: caption || null,
        uploadedById: actor.id,
      },
    });

    revalidatePath(`/claims/${claimId}/ignore`);

    return { ok: true, message: "Evidence terunggah." };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteIgnorationEvidence(attachmentId: string): Promise<ActionResult> {
  try {
    const actor = await requireActor();

    const attachment = await db.attachment.findUnique({ where: { id: attachmentId } });
    if (!attachment?.claimId || attachment.entityType !== "ClaimIgnoration") {
      throw new NotFoundError("Evidence tidak ditemukan.");
    }

    const claim = await loadClaim(attachment.claimId);
    assertCan(actor, "claim.ignore", toContext(claim));

    await db.attachment.update({
      where: { id: attachmentId },
      data: { deletedAt: new Date() },
    });

    await storage.remove(attachment.path).catch(() => undefined);

    revalidatePath(`/claims/${attachment.claimId}/ignore`);

    return { ok: true, message: "Evidence dihapus." };
  } catch (error) {
    return failure(error);
  }
}

// ─────────────────────── Jalur Pembatalan CPAR ───────────────────────

/**
 * Membatalkan satu CPAR.
 *
 * Bukan penghapusan: `cancelledAt`, `cancelledById`, dan `cancelReason` memberi makna,
 * `deletedAt` menyaring, dan kartu CPAR tetap menampilkannya supaya lubang pada nomor urut
 * punya penjelasan. Lihat docs/adr/0003-cpar-dibatalkan-tetap-terlihat.md.
 *
 * Wewenangnya bertingkat dan ditegakkan matriks izin, bukan `if` di sini: QA dan QA Dept.
 * Head pada `ISSUED`, QA Dept. Head saja begitu pengisian berjalan, dan tertutup sejak
 * `UNDER_VERIFICATION` — sejak itu isi CPAR adalah pernyataan yang sudah ditandatangani,
 * dan jalurnya REVISE, bukan pembatalan.
 */
export async function cancelCpar(cparId: string, input: unknown): Promise<ActionResult> {
  try {
    const actor = await requireActor();

    const cpar = await db.cpar.findUnique({
      where: { id: cparId },
      include: {
        claim: { select: { id: true, status: true, createdById: true } },
        cftMembers: { select: { departmentId: true } },
        sections: { select: { id: true, key: true, data: true } },
        initialDocuments: { select: { initialDocumentId: true } },
        monitoring: { select: { id: true } },
        reports: { select: { id: true } },
      },
    });

    if (!cpar) throw new NotFoundError("CPAR tidak ditemukan.");

    const context: ClaimContext = {
      status: cpar.claim.status,
      // Gerbangnya tahap CPAR ini sendiri (ADR 0001): status klaim melaporkan CPAR yang
      // paling tertinggal, dan menilai pembatalan satu CPAR dengan angka itu akan menolak
      // pembatalan yang sah hanya karena ada CPAR lain yang lebih muda.
      gateStatus: CPAR_STAGE_CLAIM_STATUS[cpar.status],
      createdById: cpar.claim.createdById,
      cpars: [
        {
          id: cpar.id,
          responsibleDeptId: cpar.responsibleDeptId,
          cftMemberDeptIds: cpar.cftMembers.map((member) => member.departmentId),
          userHeadVerifierId: cpar.userHeadVerifierId,
        },
      ],
    };

    assertCan(actor, "cpar.cancel", context);

    const parsed = cancelCparSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: "Alasan pembatalan belum lengkap.",
        fieldErrors: flattenZodErrors(parsed.error),
      };
    }

    const { reason } = parsed.data;
    const claimId = cpar.claimId;
    const requestContext = await readRequestContext();
    const cancelledAt = new Date();

    const claimStatus = await db.$transaction(async (tx) => {
      /*
       * Periode dibaca di dalam transaksi karena dua anak menggantung padanya, bukan pada
       * CPAR: `MonitoringCheck` dan `MonitoringResult`. Keduanya tidak punya `cparId`.
       */
      const periodIds = cpar.monitoring.map((period) => period.id);

      const checks =
        periodIds.length > 0
          ? await tx.monitoringCheck.findMany({
              where: { periodId: { in: periodIds } },
              select: { id: true },
            })
          : [];

      await tx.cpar.update({
        where: { id: cparId },
        data: {
          cancelledAt,
          cancelledById: actor.id,
          cancelReason: reason,
          // Keduanya diset bersama: yang satu memberi makna, yang lain menyaring.
          deletedAt: cancelledAt,
        },
      });

      /*
       * Cascade ke anak yang membawa `claimId`.
       *
       * Mereka terbaca **langsung dari klaim**, tanpa melewati CPAR-nya — `claim-package.ts`
       * mengambil dokumen dengan `where: { claimId }`, bukan lewat relasi. Menandai
       * `Cpar.deletedAt` saja karena itu tidak menyembunyikan mereka, dan hasilnya bukan
       * CPAR yang dibatalkan melainkan CPAR yang setengah hilang — dengan bagian yang
       * tertinggal justru yang paling terlihat.
       *
       * `MonitoringResult` tidak ada pada daftar empat anak yang disebut Q8; ia ditemukan
       * saat menelusuri seluruh keturunan CPAR lewat foreign key. Ia membawa `claimId`,
       * ia soft delete, dan ia terbaca dari klaim — jadi alasan yang sama berlaku padanya.
       */
      await Promise.all([
        tx.monitoringPeriod.updateMany({ where: { cparId }, data: { deletedAt: cancelledAt } }),
        tx.monitoringCheckItem.updateMany({ where: { cparId }, data: { deletedAt: cancelledAt } }),
        tx.improvementReport.updateMany({ where: { cparId }, data: { deletedAt: cancelledAt } }),
        tx.generatedDocument.updateMany({ where: { cparId }, data: { deletedAt: cancelledAt } }),
        periodIds.length > 0
          ? tx.monitoringResult.updateMany({
              where: { periodId: { in: periodIds } },
              data: { deletedAt: cancelledAt },
            })
          : Promise.resolve(null),
      ]);

      /*
       * Lampiran: `Attachment` juga membawa `claimId` dan terbaca langsung dari klaim,
       * tetapi tautannya polimorfik lewat `entityType`/`entityId`, bukan foreign key.
       * Jadi id sasarannya dikumpulkan dari CPAR ini dan keturunannya.
       *
       * `CparActionItem` memakai penanda baris yang tersimpan di `CparSection.data`, jadi
       * ia dibaca dari section CPAR ini. `CparInitialDocument` ditangani terpisah di bawah,
       * karena `entityId`-nya tidak menunjuk satu CPAR tertentu.
       */
      const actionItemIds = cpar.sections
        .filter((section) => isActionPlanSection(section.key))
        .flatMap((section) => [...itemIds(readActionPlan(section.data))]);

      await Promise.all([
        tx.attachment.updateMany({
          where: { claimId, entityType: OTHER_EVIDENCE_ENTITY, entityId: cparId },
          data: { deletedAt: cancelledAt },
        }),
        tx.attachment.updateMany({
          where: {
            claimId,
            entityType: "CparSection",
            entityId: { in: cpar.sections.map((section) => section.id) },
          },
          data: { deletedAt: cancelledAt },
        }),
        actionItemIds.length > 0
          ? tx.attachment.updateMany({
              where: { claimId, entityType: ACTION_ITEM_ENTITY, entityId: { in: actionItemIds } },
              data: { deletedAt: cancelledAt },
            })
          : Promise.resolve(null),
        periodIds.length > 0
          ? tx.attachment.updateMany({
              where: { claimId, entityType: "MonitoringPeriod", entityId: { in: periodIds } },
              data: { deletedAt: cancelledAt },
            })
          : Promise.resolve(null),
        checks.length > 0
          ? tx.attachment.updateMany({
              where: {
                claimId,
                entityType: "MonitoringCheck",
                entityId: { in: checks.map((check) => check.id) },
              },
              data: { deletedAt: cancelledAt },
            })
          : Promise.resolve(null),
        cpar.reports.length > 0
          ? tx.attachment.updateMany({
              where: {
                claimId,
                entityType: "ImprovementReport",
                entityId: { in: cpar.reports.map((report) => report.id) },
              },
              data: { deletedAt: cancelledAt },
            })
          : Promise.resolve(null),
      ]);

      /*
       * Lampiran Initial Document Request, satu-satunya yang tidak dapat dipastikan dari
       * barisnya sendiri.
       *
       * `entityId`-nya id dokumen yang **diminta**, bukan id baris permintaannya: baris itu
       * berkunci gabungan (cparId, initialDocumentId) dan tidak punya id tunggal. Akibatnya
       * dua CPAR pada klaim yang sama yang meminta "4M Change Point Sheet" berbagi satu
       * `(claimId, entityId)` yang sama persis, dan tidak ada kolom yang memisahkan mereka.
       *
       * Jadi yang dibatalkan hanya yang tidak ambigu: dokumen yang diminta CPAR ini dan
       * tidak diminta CPAR lain yang masih hidup pada klaim yang sama. Yang dipakai bersama
       * sengaja ditinggalkan — menghapusnya akan mencabut berkas dari CPAR yang masih
       * berjalan, dan itu kerusakan yang lebih besar daripada satu berkas yang tertinggal.
       */
      const requestedHere = cpar.initialDocuments.map((entry) => entry.initialDocumentId);

      if (requestedHere.length > 0) {
        const alsoRequestedElsewhere = await tx.cparInitialDocument.findMany({
          where: {
            initialDocumentId: { in: requestedHere },
            cparId: { not: cparId },
            cpar: { claimId },
          },
          select: { initialDocumentId: true },
        });

        const shared = new Set(alsoRequestedElsewhere.map((entry) => entry.initialDocumentId));
        const exclusive = requestedHere.filter((id) => !shared.has(id));

        if (exclusive.length > 0) {
          await tx.attachment.updateMany({
            where: { claimId, entityType: INITIAL_DOCUMENT_ENTITY, entityId: { in: exclusive } },
            data: { deletedAt: cancelledAt },
          });
        }
      }

      // Status klaim dihitung ulang dari CPAR yang tersisa. Bila ini CPAR terakhir, klaim
      // kembali ke PUBLISHED dan jalur Ignore terbuka lagi dari sana (docs/adr/0005-wewenang-pembatalan-cpar-bertingkat.md).
      const nextStatus = await syncClaimStatus(tx, claimId);

      await writeAuditLog(
        tx,
        {
          actorId: actor.id,
          entityType: "Cpar",
          entityId: cparId,
          claimId,
          action: "cpar.cancel",
          fromStatus: cpar.claim.status,
          toStatus: nextStatus,
          payloadDiff: {
            cparNo: cpar.cparNo,
            cparStatus: cpar.status,
            cycle: cpar.cycle,
            comment: reason,
            cascaded: {
              monitoringPeriods: periodIds.length,
              monitoringChecks: checks.length,
              improvementReports: cpar.reports.length,
              actionItemEvidence: actionItemIds.length,
              initialDocumentsRequested: requestedHere.length,
            },
          },
        },
        requestContext,
      );

      return nextStatus;
    });

    after(async () => {
      await notifyCparCancelled(
        claimId,
        cparId,
        { id: actor.id, name: actor.name, jobTitle: actor.jobTitle },
        reason,
      );
    });

    revalidatePath("/claims");
    revalidatePath(`/claims/${claimId}`);
    revalidatePath(`/cpar/${cparId}`);

    return {
      ok: true,
      message:
        claimStatus === "PUBLISHED"
          ? `${cpar.cparNo} dibatalkan. Klaim kembali menunggu keputusan penanganan.`
          : `${cpar.cparNo} dibatalkan.`,
    };
  } catch (error) {
    return failure(error);
  }
}

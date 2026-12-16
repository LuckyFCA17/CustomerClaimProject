import "server-only";

import type { NotificationType, RoleCode } from "@/generated/prisma/enums";
import { statusMeta } from "@/config/claim-status";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { draftLabel } from "@/lib/numbering";
import {
  dispatchNotification,
  emailsForDepartment,
  emailsForGroup,
  emailsForRoles,
  enqueueNotification,
  unique,
  withoutDuplicates,
} from "@/lib/notifications";
import {
  SECTION_LABEL,
  VERIFIER_CAPACITY_LABEL,
  requiredVerifiers,
  verificationProgress,
} from "@/lib/cpar";
import { renderSubject } from "@/emails/templates";
import type { ClaimEmailPayload } from "@/emails/types";
import {
  generateClaimDocuments,
  generateClosingDocuments,
  generateCparDocument,
} from "@/server/claim-documents";

/**
 * Notifikasi Modul 1 (§8 baris 1, 2, dan 3).
 *
 * Seluruhnya dijalankan setelah transaksi perpindahan status commit. Urutannya:
 * cetak PDF → antrekan notifikasi → kirim. Kegagalan di tahap mana pun tidak pernah
 * membatalkan perubahan status yang sudah terjadi; yang gagal tercatat di tabel
 * Notification dan terlihat di halaman log.
 */

/**
 * Pelaku pada pengingat terjadwal.
 *
 * Pengingat tidak punya pelaku manusia — tidak seorang pun menekan tombol. Menuliskan
 * nama orang terakhir yang menyentuh klaim akan terbaca seolah ia yang menagih.
 */
const SCHEDULER = { id: "system", name: "NCC Portal", jobTitle: "Pengingat otomatis" };

const TYPE_LABEL: Record<string, string> = {
  OFFICIAL: "Official",
  NON_OFFICIAL: "Non-Official",
  INFORMATION_ONLY: "Information Only",
};

function appBase(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

function portalUrl(claimId: string): string {
  return `${appBase()}/claims/${claimId}`;
}

function cparUrl(claimId: string): string {
  return `${appBase()}/cpar/${claimId}`;
}

function monitoringUrl(claimId: string): string {
  return `${appBase()}/monitoring/${claimId}`;
}

type PayloadExtras = Partial<
  Pick<
    ClaimEmailPayload,
    | "comment"
    | "attachmentNames"
    | "cparNo"
    | "responsibleDept"
    | "cftMembers"
    | "initialDocuments"
    | "dueDate"
    | "cycle"
    | "cparUrl"
    | "verifierCapacities"
    | "targetSections"
    | "picName"
    | "requestedItems"
    | "periods"
    | "periodNo"
  >
>;

async function buildPayload(
  claimId: string,
  actor: { name: string; jobTitle: string },
  extra: PayloadExtras = {},
): Promise<ClaimEmailPayload> {
  const claim = await db.claim.findUniqueOrThrow({
    where: { id: claimId },
    include: {
      productCategory: { select: { name: true } },
      ncDetail: { select: { name: true } },
      customer: { select: { name: true } },
    },
  });

  return {
    claimId: claim.id,
    claimNo: claim.claimNo ?? draftLabel(claim.id),
    claimType: claim.type ? (TYPE_LABEL[claim.type] ?? claim.type) : "—",
    statusLabel: statusMeta(claim.status).label,
    partName: claim.partName,
    internalPartNo: claim.internalPartNo,
    customerPartNo: claim.customerPartNo,
    customerName: claim.customer?.name ?? null,
    ncDetail: claim.ncDetail?.name ?? null,
    productCategory: claim.productCategory?.name ?? null,
    dateOfOccurrence: claim.dateOfOccurrence ? formatDate(claim.dateOfOccurrence) : null,
    dateOfReceived: claim.dateOfReceived ? formatDate(claim.dateOfReceived) : null,
    qualityProblem: claim.qualityProblem,
    actorName: actor.name,
    actorJobTitle: actor.jobTitle,
    comment: extra.comment ?? null,
    portalUrl: portalUrl(claim.id),
    attachmentNames: extra.attachmentNames,
    cparNo: extra.cparNo ?? null,
    responsibleDept: extra.responsibleDept ?? null,
    cftMembers: extra.cftMembers,
    initialDocuments: extra.initialDocuments,
    dueDate: extra.dueDate ?? null,
    cycle: extra.cycle ?? null,
    cparUrl: extra.cparUrl ?? null,
    verifierCapacities: extra.verifierCapacities,
    targetSections: extra.targetSections,
    picName: extra.picName ?? null,
    requestedItems: extra.requestedItems,
    periods: extra.periods,
    periodNo: extra.periodNo ?? null,
  };
}

interface QueueInput {
  readonly type: NotificationType;
  readonly claimId: string;
  readonly dedupeKey: string;
  readonly to: readonly string[];
  readonly cc?: readonly string[];
  readonly payload: ClaimEmailPayload;
  readonly attachmentPaths?: readonly string[];
}

async function queueAndSend(input: QueueInput): Promise<void> {
  const to = unique(input.to);

  if (to.length === 0) {
    console.warn(`Notifikasi ${input.type} untuk klaim ${input.claimId} tidak punya penerima.`);
    return;
  }

  const notificationId = await db.$transaction((tx) =>
    enqueueNotification(tx, {
      type: input.type,
      claimId: input.claimId,
      dedupeKey: input.dedupeKey,
      subject: renderSubject(input.type, input.payload),
      recipients: to,
      ccRecipients: withoutDuplicates(to, input.cc ?? []),
      payload: input.payload,
      attachmentPaths: input.attachmentPaths,
    }),
  );

  // null berarti dedupeKey sudah pernah dipakai — email itu sudah pernah diantrekan.
  if (!notificationId) return;

  await dispatchNotification(notificationId);
}

/** §8 #1 — klaim di-submit QA, QA Dept. Head diminta mereview. */
export async function notifyClaimSubmitted(
  claimId: string,
  actor: { id: string; name: string; jobTitle: string },
  submittedAt: Date,
): Promise<void> {
  const documents = await generateClaimDocuments(claimId, actor.id);

  const payload = await buildPayload(claimId, actor, {
    attachmentNames: documents.map((document) => document.filename),
  });

  await queueAndSend({
    type: "CLAIM_REVIEW_REQUEST",
    claimId,
    // Pengiriman ulang setelah revisi adalah peristiwa baru, jadi waktunya ikut
    // masuk kunci — tanpa itu permintaan review kedua tidak akan pernah terkirim.
    dedupeKey: `CLAIM_REVIEW_REQUEST:${claimId}:${submittedAt.toISOString()}`,
    to: await emailsForRoles(["QA_HEAD"]),
    payload,
    attachmentPaths: documents.map((document) => document.path),
  });
}

/** §8 #2 — QA Dept. Head meminta revisi; hanya pembuat klaim yang perlu tahu. */
export async function notifyClaimRevisionRequested(
  claimId: string,
  actor: { id: string; name: string; jobTitle: string },
  reviewedAt: Date,
  comment: string | null,
): Promise<void> {
  const claim = await db.claim.findUniqueOrThrow({
    where: { id: claimId },
    select: { createdBy: { select: { email: true } } },
  });

  const payload = await buildPayload(claimId, actor, { comment });

  await queueAndSend({
    type: "CLAIM_REVISION_REQUEST",
    claimId,
    dedupeKey: `CLAIM_REVISION_REQUEST:${claimId}:${reviewedAt.toISOString()}`,
    to: [claim.createdBy.email],
    payload,
  });
}

/** §8 #3 — klaim disetujui; seluruh user portal menerima kedua PDF. */
export async function notifyClaimPublished(
  claimId: string,
  actor: { id: string; name: string; jobTitle: string },
): Promise<void> {
  // Dokumen dicetak ulang setelah approve supaya blok tanda tangan memuat nama
  // dan waktu persetujuan QA Dept. Head, bukan lembar yang masih kosong.
  const documents = await generateClaimDocuments(claimId, actor.id);

  const payload = await buildPayload(claimId, actor, {
    attachmentNames: documents.map((document) => document.filename),
  });

  await queueAndSend({
    type: "NEW_CUSTOMER_CLAIM",
    claimId,
    dedupeKey: `NEW_CUSTOMER_CLAIM:${claimId}`,
    to: await emailsForGroup("ALL_PORTAL_USERS"),
    payload,
    attachmentPaths: documents.map((document) => document.path),
  });
}

/** §8 #4 — CPAR terbit; departemen penanggung jawab dan anggota CFT diminta mengisinya. */
export async function notifyCparIssued(
  cparId: string,
  actor: { id: string; name: string; jobTitle: string },
): Promise<void> {
  const cpar = await db.cpar.findUniqueOrThrow({
    where: { id: cparId },
    include: {
      responsibleDept: { select: { id: true, name: true, email: true } },
      cftMembers: { include: { department: { select: { id: true, name: true, email: true } } } },
      initialDocuments: { include: { initialDocument: { select: { name: true } } } },
    },
  });

  const claimId = cpar.claimId;

  const departmentIds = [cpar.responsibleDeptId, ...cpar.cftMembers.map((m) => m.departmentId)];

  // Penerima adalah orang, bukan hanya milis departemen: milis bisa saja belum diisi,
  // dan CPAR yang tidak terbaca siapa pun adalah kegagalan yang paling mahal di sini.
  const people = (
    await Promise.all(departmentIds.map((id) => emailsForDepartment(id)))
  ).flat();

  const mailboxes = [cpar.responsibleDept.email, ...cpar.cftMembers.map((m) => m.department.email)]
    .filter((email): email is string => Boolean(email));

  const payload = await buildPayload(claimId, actor, {
    cparNo: cpar.cparNo,
    responsibleDept: cpar.responsibleDept.name,
    cftMembers: cpar.cftMembers.map((member) => member.department.name),
    initialDocuments: cpar.initialDocuments.map((entry) => entry.initialDocument.name),
    dueDate: formatDate(cpar.dueDate),
  });

  await queueAndSend({
    type: "CPAR_REQUEST",
    claimId,
    dedupeKey: `CPAR_REQUEST:${cpar.id}:${cpar.cycle}`,
    to: unique([...people, ...mailboxes]),
    cc: await emailsForRoles(["QA_HEAD"]),
    payload,
  });
}

/**
 * §8 — CPAR dibatalkan; penerima yang sama dengan CPAR_REQUEST diberi tahu.
 *
 * Penerimanya sengaja persis sama: orang yang diminta mengerjakan sesuatu adalah orang
 * yang harus tahu bahwa permintaan itu dicabut. Lihat
 * docs/adr/0005-wewenang-pembatalan-cpar-bertingkat.md. Mengabarkan ke daftar yang lebih sempit
 * berarti ada departemen CFT yang tetap mengisi CPAR yang sudah tidak ada.
 *
 * `claimId` diminta sebagai argumen, bukan dibaca dari CPAR-nya, karena pada titik ini
 * CPAR-nya sudah ber-`deletedAt`: `db.cpar.findUnique` tidak akan menemukannya. Penyaring
 * tingkat atas memang dipaksakan tanpa jalan keluar, dan satu-satunya jalur membaca baris
 * yang dibatalkan adalah lewat relasi — di situ `deletedAt: undefined` dihormati.
 * Lihat docs/adr/0002-penyaringan-include-bertingkat.md.
 */
export async function notifyCparCancelled(
  claimId: string,
  cparId: string,
  actor: { id: string; name: string; jobTitle: string },
  reason: string,
): Promise<void> {
  const claim = await db.claim.findUniqueOrThrow({
    where: { id: claimId },
    select: {
      cpars: {
        // Jalan keluar bertipe, bukan kelalaian: CPAR yang dicari memang yang dibatalkan.
        where: { id: cparId, deletedAt: undefined },
        select: {
          cparNo: true,
          responsibleDeptId: true,
          responsibleDept: { select: { name: true, email: true } },
          cftMembers: {
            select: { departmentId: true, department: { select: { email: true } } },
          },
        },
      },
    },
  });

  const cpar = claim.cpars[0];

  // Tidak dilempar: notifikasi berjalan di `after()`, setelah respons terkirim, jadi
  // lemparan di sini hanya menjadi galat yang tidak dilihat siapa pun. Pembatalannya
  // sendiri sudah tersimpan dan tercatat di audit log.
  if (!cpar) return;

  const departmentIds = [cpar.responsibleDeptId, ...cpar.cftMembers.map((m) => m.departmentId)];

  const people = (await Promise.all(departmentIds.map((id) => emailsForDepartment(id)))).flat();

  const mailboxes = [cpar.responsibleDept.email, ...cpar.cftMembers.map((m) => m.department.email)]
    .filter((email): email is string => Boolean(email));

  const payload = await buildPayload(claimId, actor, {
    cparNo: cpar.cparNo,
    responsibleDept: cpar.responsibleDept.name,
    comment: reason,
  });

  await queueAndSend({
    type: "CPAR_CANCELLED",
    claimId,
    // Nomor CPAR tidak pernah dipakai ulang dan pembatalan hanya terjadi sekali, jadi
    // siklus tidak ikut ke dalam kunci — tidak seperti CPAR_REQUEST yang terbit ulang.
    dedupeKey: `CPAR_CANCELLED:${cparId}`,
    to: unique([...people, ...mailboxes]),
    cc: await emailsForRoles(["QA_HEAD"]),
    payload,
  });
}

// ─────────────────────── Modul 3: rantai verifikasi ───────────────────────

async function loadCparContext(cparId: string) {
  return db.cpar.findUniqueOrThrow({
    where: { id: cparId },
    include: {
      responsibleDept: { select: { id: true, name: true } },
      sections: { select: { key: true, filledBy: { select: { email: true } } } },
    },
  });
}

/**
 * Alamat seluruh kapasitas verifier wajib pada sebuah CPAR.
 *
 * USER_HEAD disaring ke departemen penanggung jawab saja — head dept lain tidak diminta
 * memutuskan, sejalan dengan `verifierCapacity` yang menolak kapasitas itu dari mereka.
 * Tanpa penyaringan ini, seluruh head dept akan menerima permintaan yang tidak dapat
 * mereka penuhi.
 */
async function verifierEmails(responsibleDeptId: string): Promise<readonly string[]> {
  const users = await db.user.findMany({
    where: {
      isActive: true,
      OR: [
        { roles: { some: { role: { code: { in: ["QA_HEAD", "FACTORY_MGR", "PRESDIR"] } } } } },
        {
          departmentId: responsibleDeptId,
          roles: { some: { role: { code: "USER_HEAD" } } },
        },
      ],
    },
    select: { email: true },
  });

  return unique(users.map((user) => user.email));
}

function capacityLabels(): readonly string[] {
  return requiredVerifiers().map((role) => VERIFIER_CAPACITY_LABEL[role] ?? role);
}

/** §8 #7 — CPAR dikirim final; kapasitas verifier wajib diminta memutuskan. */
export async function notifyCparUnderVerification(
  cparId: string,
  actor: { id: string; name: string; jobTitle: string },
): Promise<void> {
  const cpar = await loadCparContext(cparId);
  const claimId = cpar.claimId;

  const payload = await buildPayload(claimId, actor, {
    cparNo: cpar.cparNo,
    responsibleDept: cpar.responsibleDept.name,
    dueDate: formatDate(cpar.dueDate),
    cycle: cpar.cycle,
    cparUrl: cparUrl(claimId),
    verifierCapacities: capacityLabels(),
  });

  await queueAndSend({
    type: "CPAR_REVIEW_REQUEST",
    claimId,
    dedupeKey: `CPAR_REVIEW_REQUEST:${cpar.id}:${cpar.cycle}`,
    to: await verifierEmails(cpar.responsibleDeptId),
    cc: await emailsForRoles(["QA_HEAD"]),
    payload,
  });
}

/**
 * §8 #9 — verifier meminta perbaikan; yang perlu tahu adalah para pengisi section.
 *
 * `cycle` yang diterima adalah siklus yang baru saja ditutup, bukan siklus baru: kunci
 * dedupe harus menandai keputusan itu, dan satu REVISE per siklus hanya mungkin sekali.
 */
export async function notifyCparRevisionRequested(
  cparId: string,
  actor: { id: string; name: string; jobTitle: string },
  cycle: number,
  comment: string | null,
): Promise<void> {
  const cpar = await loadCparContext(cparId);
  const claimId = cpar.claimId;

  const targeted = await db.cparSection.findMany({
    where: { cparId: cpar.id, revisionNote: { not: null } },
    select: { key: true },
  });

  // Pengisi section adalah penerima utama. Bila belum ada yang mengisi sama sekali,
  // permintaan jatuh ke departemen penanggung jawab supaya tidak hilang tanpa penerima.
  const fillers = unique(
    cpar.sections
      .map((section) => section.filledBy?.email)
      .filter((email): email is string => Boolean(email)),
  );

  const recipients =
    fillers.length > 0 ? fillers : await emailsForDepartment(cpar.responsibleDeptId);

  const payload = await buildPayload(claimId, actor, {
    cparNo: cpar.cparNo,
    responsibleDept: cpar.responsibleDept.name,
    comment,
    cycle: cpar.cycle,
    cparUrl: cparUrl(claimId),
    targetSections: targeted.map((section) => SECTION_LABEL[section.key]),
  });

  await queueAndSend({
    type: "CPAR_REVISION_REQUEST",
    claimId,
    dedupeKey: `CPAR_REVISION_REQUEST:${cpar.id}:${cycle}`,
    to: recipients,
    cc: await emailsForRoles(["QA", "QA_HEAD"]),
    payload,
  });
}

/** §8 #10 — CPAR disetujui seluruh verifier; seluruh user portal diberi tahu. */
export async function notifyCparApproved(
  cparId: string,
  actor: { id: string; name: string; jobTitle: string },
  cycle: number,
): Promise<void> {
  const cpar = await loadCparContext(cparId);
  const claimId = cpar.claimId;
  const document = await generateCparDocument(cparId, actor.id);

  const payload = await buildPayload(claimId, actor, {
    cparNo: cpar.cparNo,
    responsibleDept: cpar.responsibleDept.name,
    cycle,
    cparUrl: cparUrl(claimId),
    verifierCapacities: capacityLabels(),
    attachmentNames: document ? [document.filename] : undefined,
  });

  await queueAndSend({
    type: "CPAR_APPROVED",
    claimId,
    dedupeKey: `CPAR_APPROVED:${cpar.id}:${cycle}`,
    to: await emailsForGroup("ALL_PORTAL_USERS"),
    payload,
    attachmentPaths: document ? [document.path] : undefined,
  });
}

// ─────────────────────── Modul 4: pemantauan CAPA ───────────────────────

/**
 * Pihak yang terlibat pada sebuah CPAR: departemen penanggung jawab, anggota CFT,
 * dan QA. Dipakai oleh notifikasi yang harus sampai ke semua orang yang pernah
 * menyentuh countermeasure-nya, bukan hanya ke pengisi terakhir.
 */
async function cparParticipants(cparId: string): Promise<readonly string[]> {
  const cpar = await db.cpar.findUniqueOrThrow({
    where: { id: cparId },
    select: {
      responsibleDeptId: true,
      cftMembers: { select: { departmentId: true } },
    },
  });

  const departmentIds = [
    cpar.responsibleDeptId,
    ...cpar.cftMembers.map((member) => member.departmentId),
  ];

  const people = (await Promise.all(departmentIds.map((id) => emailsForDepartment(id)))).flat();

  return unique([...people, ...(await emailsForRoles(["QA", "QA_HEAD"]))]);
}

/**
 * Permintaan evidence kepada satu orang.
 *
 * Dipakai dua tempat: PIC yang diminta melengkapi Initial Document Request, dan PIC yang
 * diminta mengerjakan tindakan pada permanent countermeasure atau standardization &
 * horizontal deployment. Keduanya peristiwa yang sama bentuknya — seseorang ditugaskan
 * dan perlu tahu — jadi satu jenis notifikasi, bukan dua.
 *
 * Dikirim hanya kepada orangnya. Menembuskannya ke QA Head pada tiap penunjukan akan
 * mengubah kotak masuk beliau menjadi catatan pembagian tugas harian, dan notifikasi yang
 * terlalu sering datang berhenti dibaca.
 *
 * Penerima yang tidak punya alamat email tidak menggagalkan apa pun: penunjukannya sudah
 * tersimpan, dan yang hilang hanya kabarnya.
 */
export async function notifyEvidenceRequested(
  cparId: string,
  actor: { id: string; name: string; jobTitle: string },
  request: {
    readonly picId: string;
    readonly items: readonly string[];
    readonly dedupeKey: string;
    readonly dueDate?: string | null;
  },
): Promise<void> {
  if (request.items.length === 0) return;

  const pic = await db.user.findFirst({
    where: { id: request.picId, isActive: true },
    select: { name: true, email: true },
  });

  if (!pic?.email) return;

  const cpar = await db.cpar.findUnique({
    where: { id: cparId },
    include: { responsibleDept: { select: { name: true } } },
  });

  if (!cpar) return;

  const claimId = cpar.claimId;

  const payload = await buildPayload(claimId, actor, {
    cparNo: cpar?.cparNo ?? null,
    responsibleDept: cpar?.responsibleDept.name ?? null,
    cycle: cpar?.cycle ?? null,
    cparUrl: cparUrl(claimId),
    dueDate: request.dueDate ?? (cpar ? formatDate(cpar.dueDate) : null),
    picName: pic.name,
    requestedItems: request.items,
  });

  await queueAndSend({
    type: "CPAR_EVIDENCE_REQUEST",
    claimId,
    dedupeKey: request.dedupeKey,
    to: [pic.email],
    payload,
  });
}

/** §8 #11 — periode pemantauan dibuka; departemen pelaksana diminta mengumpulkan bukti. */
export async function notifyMonitoringStarted(
  cparId: string,
  actor: { id: string; name: string; jobTitle: string },
): Promise<void> {
  const cpar = await db.cpar.findUniqueOrThrow({
    where: { id: cparId },
    include: { responsibleDept: { select: { id: true, name: true } } },
  });

  const claimId = cpar.claimId;

  const periods = await db.monitoringPeriod.findMany({
    where: { claimId, cycle: cpar.cycle },
    orderBy: { periodNo: "asc" },
    select: { id: true, periodNo: true, dueDate: true },
  });

  if (periods.length === 0) return;

  const payload = await buildPayload(claimId, actor, {
    cparNo: cpar.cparNo,
    responsibleDept: cpar.responsibleDept.name,
    cycle: cpar.cycle,
    cparUrl: monitoringUrl(claimId),
    dueDate: formatDate(periods[periods.length - 1].dueDate),
    periods: periods.map((period) => `Periode ${period.periodNo} — ${formatDate(period.dueDate)}`),
  });

  await queueAndSend({
    type: "MONITORING_EVIDENCE_REQUEST",
    claimId,
    // Kunci memakai periode pertama: satu pembukaan jadwal = satu permintaan, dan
    // membuka ulang siklus berikutnya menghasilkan periode dengan id yang berbeda.
    dedupeKey: `MONITORING_EVIDENCE_REQUEST:${periods[0].id}`,
    to: await emailsForDepartment(cpar.responsibleDept.id),
    cc: await emailsForRoles(["QA_HEAD"]),
    payload,
  });
}

/** §8 #13 — satu periode gagal; seluruh pihak CPAR perlu tahu countermeasure dibuka lagi. */
export async function notifyCapaNotEffective(
  cparId: string,
  actor: { id: string; name: string; jobTitle: string },
  periodId: string,
  periodNo: number,
  note: string | null,
): Promise<void> {
  const cpar = await db.cpar.findUniqueOrThrow({
    where: { id: cparId },
    include: { responsibleDept: { select: { name: true } } },
  });

  const claimId = cpar.claimId;

  const payload = await buildPayload(claimId, actor, {
    cparNo: cpar.cparNo,
    responsibleDept: cpar.responsibleDept.name,
    // Siklus CPAR sudah dinaikkan sebelum notifikasi berjalan, jadi yang disebut
    // adalah siklus baru tempat perbaikan akan dikerjakan.
    cycle: cpar.cycle,
    cparUrl: cparUrl(claimId),
    comment: note,
    periodNo,
  });

  await queueAndSend({
    type: "CAPA_NOT_EFFECTIVE",
    claimId,
    dedupeKey: `CAPA_NOT_EFFECTIVE:${periodId}`,
    to: await cparParticipants(cparId),
    payload,
  });
}

/** §8 #14 — seluruh periode efektif dan laporan tersimpan; klaim ditutup. */
export async function notifyMonitoringFinished(
  cparId: string,
  actor: { id: string; name: string; jobTitle: string },
  cycle: number,
): Promise<void> {
  const cpar = await db.cpar.findUniqueOrThrow({
    where: { id: cparId },
    include: { responsibleDept: { select: { name: true } } },
  });

  const claimId = cpar.claimId;

  const report = await db.improvementReport.findFirst({
    where: { claimId, cycle },
    orderBy: { submittedAt: "desc" },
    select: { summary: true },
  });

  const periods = await db.monitoringPeriod.findMany({
    where: { claimId, cycle },
    orderBy: { periodNo: "asc" },
    select: { periodNo: true, filledAt: true },
  });

  const documents = await generateClosingDocuments(cparId, actor.id);

  const payload = await buildPayload(claimId, actor, {
    cparNo: cpar.cparNo,
    responsibleDept: cpar.responsibleDept.name,
    cycle,
    cparUrl: monitoringUrl(claimId),
    comment: report?.summary ?? null,
    periods: periods.map(
      (period) =>
        `Periode ${period.periodNo} — Effective${period.filledAt ? ` (${formatDate(period.filledAt)})` : ""}`,
    ),
    attachmentNames: documents.map((document) => document.filename),
  });

  await queueAndSend({
    type: "MONITORING_FINISHED",
    claimId,
    dedupeKey: `MONITORING_FINISHED:${claimId}:${cycle}`,
    to: await emailsForGroup("ALL_PORTAL_USERS"),
    payload,
    attachmentPaths: documents.map((document) => document.path),
  });
}

/** §8 #5 — klaim ditutup tanpa CPAR; seluruh user portal perlu tahu agar tidak menunggu. */
export async function notifyClaimIgnored(
  claimId: string,
  actor: { id: string; name: string; jobTitle: string },
  reason: string,
): Promise<void> {
  const evidence = await db.attachment.findMany({
    where: { entityType: "ClaimIgnoration", entityId: claimId },
    select: { path: true, originalName: true },
    orderBy: { createdAt: "asc" },
  });

  const payload = await buildPayload(claimId, actor, {
    comment: reason,
    attachmentNames: evidence.map((item) => item.originalName),
  });

  await queueAndSend({
    type: "CLAIM_IGNORATION",
    claimId,
    dedupeKey: `CLAIM_IGNORATION:${claimId}`,
    to: await emailsForGroup("ALL_PORTAL_USERS"),
    payload,
    attachmentPaths: evidence.map((item) => item.path),
  });
}

// ─────────────────────── Pengingat terjadwal (§8 #6, #8, #12) ───────────────────────

/**
 * Tiga pengingat yang tidak dipicu perpindahan status, melainkan oleh berlalunya waktu.
 *
 * Idempotensinya ada pada `dedupeKey` yang memuat tanggal hari ini: menjalankan
 * penjadwalnya tiga kali sehari tetap menghasilkan satu email per hari per sasaran
 * (§8 kriteria penerimaan #5). Itu juga yang membuat penjadwalnya boleh sederhana —
 * tidak perlu mengingat apa yang sudah dikirim, cukup dijalankan ulang.
 */

/** Tanggal hari ini di zona Jakarta, dipakai sebagai bagian kunci idempotensi. */
function todayKey(now: Date): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

/** Siapa yang memegang kapasitas verifier tertentu pada sebuah CPAR. */
async function emailsForCapacity(
  role: RoleCode,
  responsibleDeptId: string,
): Promise<readonly string[]> {
  // USER_HEAD hanya berlaku bagi head departemen yang ditunjuk; head departemen lain
  // bukan verifier wajib CPAR ini, dan menagih mereka hanya menambah email yang salah.
  if (role === "USER_HEAD") return emailsForDepartment(responsibleDeptId, ["USER_HEAD"]);

  return emailsForRoles([role]);
}

export interface ReminderRun {
  readonly cparDaily: number;
  readonly cparReview: number;
  readonly monitoringWeekly: number;
}

/** §8 #6 — CPAR lewat tenggat dan belum dikirim; departemen penanggung jawab ditagih. */
export async function runCparDailyReminders(now = new Date()): Promise<number> {
  const overdue = await db.cpar.findMany({
    where: {
      submittedAt: null,
      dueDate: { lt: now },
      claim: { status: { in: ["CPAR_ISSUED", "CPAR_IN_PROGRESS", "CPAR_REVISION"] } },
    },
    select: {
      id: true,
      cparNo: true,
      cycle: true,
      dueDate: true,
      claimId: true,
      responsibleDeptId: true,
      responsibleDept: { select: { name: true } },
      cftMembers: { select: { departmentId: true } },
    },
  });

  const day = todayKey(now);
  let queued = 0;

  for (const cpar of overdue) {
    const departmentIds = [
      cpar.responsibleDeptId,
      ...cpar.cftMembers.map((member) => member.departmentId),
    ];
    const to = unique(
      (await Promise.all(departmentIds.map((id) => emailsForDepartment(id)))).flat(),
    );

    const payload = await buildPayload(cpar.claimId, SCHEDULER, {
      cparNo: cpar.cparNo,
      responsibleDept: cpar.responsibleDept.name,
      cycle: cpar.cycle,
      cparUrl: cparUrl(cpar.claimId),
      dueDate: formatDate(cpar.dueDate),
    });

    await queueAndSend({
      type: "CPAR_DAILY_REMINDER",
      claimId: cpar.claimId,
      dedupeKey: `CPAR_DAILY_REMINDER:${cpar.claimId}:${day}`,
      to,
      cc: await emailsForRoles(["QA", "QA_HEAD"]),
      payload,
    });

    queued += 1;
  }

  return queued;
}

/** Siklus verifikasi dianggap menggantung setelah dua hari tanpa keputusan. */
const REVIEW_GRACE_DAYS = 2;

/** §8 #8 — siklus verifikasi terbuka ≥2 hari; hanya kapasitas yang belum memutuskan. */
export async function runCparReviewReminders(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - REVIEW_GRACE_DAYS * 24 * 60 * 60 * 1000);

  const waiting = await db.cpar.findMany({
    where: {
      submittedAt: { lte: cutoff },
      claim: { status: "CPAR_UNDER_VERIFICATION" },
    },
    select: {
      id: true,
      cparNo: true,
      cycle: true,
      dueDate: true,
      claimId: true,
      responsibleDeptId: true,
      responsibleDept: { select: { name: true } },
      verifications: { select: { role: true, decision: true, cycle: true } },
    },
  });

  const day = todayKey(now);
  let queued = 0;

  for (const cpar of waiting) {
    const { pending } = verificationProgress(cpar.verifications, cpar.cycle);
    if (pending.length === 0) continue;

    const to = unique(
      (
        await Promise.all(
          pending.map((role) => emailsForCapacity(role, cpar.responsibleDeptId)),
        )
      ).flat(),
    );

    const payload = await buildPayload(cpar.claimId, SCHEDULER, {
      cparNo: cpar.cparNo,
      responsibleDept: cpar.responsibleDept.name,
      cycle: cpar.cycle,
      cparUrl: cparUrl(cpar.claimId),
      dueDate: formatDate(cpar.dueDate),
      verifierCapacities: pending.map((role) => VERIFIER_CAPACITY_LABEL[role] ?? role),
    });

    await queueAndSend({
      type: "CPAR_REVIEW_REMINDER",
      claimId: cpar.claimId,
      dedupeKey: `CPAR_REVIEW_REMINDER:${cpar.id}:${cpar.cycle}:${day}`,
      to,
      payload,
    });

    queued += 1;
  }

  return queued;
}

/** §8 #12 — periode pemantauan jatuh tempo besok dan belum dinilai. */
export async function runMonitoringWeeklyReminders(now = new Date()): Promise<number> {
  // Rentang satu hari penuh: periode yang jatuh tempo besok, berapa pun jamnya.
  const from = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  from.setUTCHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000 - 1);

  const periods = await db.monitoringPeriod.findMany({
    where: {
      status: "PENDING",
      dueDate: { gte: from, lte: to },
      claim: { status: "CAPA_MONITORING" },
    },
    select: {
      id: true,
      periodNo: true,
      dueDate: true,
      cycle: true,
      claimId: true,
      cpar: {
        select: {
          cparNo: true,
          responsibleDeptId: true,
          responsibleDept: { select: { name: true } },
        },
      },
    },
  });

  const day = todayKey(now);
  let queued = 0;

  for (const period of periods) {
    const cpar = period.cpar;

    const payload = await buildPayload(period.claimId, SCHEDULER, {
      cparNo: cpar.cparNo,
      responsibleDept: cpar.responsibleDept.name,
      cycle: period.cycle,
      cparUrl: monitoringUrl(period.claimId),
      dueDate: formatDate(period.dueDate),
      periodNo: period.periodNo,
    });

    await queueAndSend({
      type: "MONITORING_WEEKLY_REMINDER",
      claimId: period.claimId,
      dedupeKey: `MONITORING_WEEKLY_REMINDER:${period.id}:${day}`,
      to: await emailsForDepartment(cpar.responsibleDeptId, ["USER_DEPT", "USER_HEAD"]),
      cc: await emailsForRoles(["FACTORY_MGR"]),
      payload,
    });

    queued += 1;
  }

  return queued;
}

/**
 * Menjalankan ketiganya.
 *
 * Satu gagal tidak menghentikan dua lainnya: pengingat yang tidak terkirim hari ini
 * akan dicoba lagi besok, sedangkan menghentikan seluruh penjadwal karena satu klaim
 * bermasalah membuat semua orang kehilangan pengingatnya.
 */
export async function runReminders(now = new Date()): Promise<ReminderRun> {
  const [cparDaily, cparReview, monitoringWeekly] = await Promise.all([
    runCparDailyReminders(now).catch(reminderFailure("CPAR_DAILY_REMINDER")),
    runCparReviewReminders(now).catch(reminderFailure("CPAR_REVIEW_REMINDER")),
    runMonitoringWeeklyReminders(now).catch(reminderFailure("MONITORING_WEEKLY_REMINDER")),
  ]);

  return { cparDaily, cparReview, monitoringWeekly };
}

function reminderFailure(type: string) {
  return (error: unknown) => {
    console.error(`Pengingat ${type} gagal dijalankan:`, error);
    return 0;
  };
}

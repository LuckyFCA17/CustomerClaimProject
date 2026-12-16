import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound, redirect } from "next/navigation";
import { CalendarClock, FileText, Printer } from "lucide-react";

import {
  ActionPlanEditor,
  type ItemEvidence,
  type PicOption,
} from "@/components/cpar/action-plan-editor";
import { OtherEvidence, type OtherEvidenceFile } from "@/components/cpar/other-evidence";
import {
  InitialDocuments,
  type RequestedDocument,
  type RequestedDocumentFile,
} from "@/components/cpar/initial-documents";
import { CparSectionKey } from "@/generated/prisma/enums";
import { readEnumList } from "@/lib/json-lists";
import { ProblemDescriptionPanel } from "@/components/cpar/problem-description";
import { ProcessFlowEditor } from "@/components/cpar/process-flow-editor";
import { RootCauseEditor } from "@/components/cpar/root-cause-editor";
import { TemporaryActionEditor } from "@/components/cpar/temporary-action-editor";
import { SectionEditor, type SectionView } from "@/components/cpar/section-editor";
import { SubmitFinal } from "@/components/cpar/submit-final";
import {
  VerificationChain,
  VerificationHistory,
  type VerificationView,
} from "@/components/cpar/verification-chain";
import { VerificationPanel } from "@/components/cpar/verification-panel";
import { StatusBadge } from "@/components/shared/status-badge";
import { closureTiming } from "@/config/claim-status";
import { StatusRail } from "@/components/shared/status-rail";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ACTION_ITEM_ENTITY,
  ACTION_PLAN_SECTIONS,
  SECTION_LABEL,
  INITIAL_DOCUMENT_ENTITY,
  OTHER_EVIDENCE_ENTITY,
  SECTION_ORDER,
  type ActionPlanSectionKey,
  missingEvidenceLabels,
  missingSectionLabels,
  requiredVerifiers,
  verificationProgress,
  verifierCapacities,
} from "@/lib/cpar";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { DOCUMENT_TITLE } from "@/lib/pdf";
import {
  can,
  canFillSection,
  canViewClaim,
  toClaimContext,
  type ClaimContext,
} from "@/lib/permissions";
import { getPortalUser } from "@/lib/session";
import { itemIds, readActionPlan } from "@/schemas/action-plan";
import { readProcessFlow } from "@/schemas/process-flow";
import { readRootCause } from "@/schemas/root-cause";
import { readTemporaryAction } from "@/schemas/temporary-action";
import { loadProblemDescription } from "@/server/cpar-problem";

export const metadata: Metadata = {
  title: "CPAR",
};

/**
 * Halaman CPAR — Modul 3 (§6).
 *
 * Alamatnya memakai id klaim, bukan id CPAR: satu klaim punya paling banyak satu CPAR
 * (PLAN D1), sehingga tautan dari halaman klaim tetap sama walau CPAR dibuat belakangan.
 *
 * Seluruh hak akses dihitung di sini dan diturunkan ke komponen sebagai boolean. Yang
 * menolak tetap server action — ini hanya menentukan apa yang digambar.
 */
export default async function CparPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getPortalUser();

  const cpar = await db.cpar.findUnique({
    where: { id },
    include: {
      claim: {
        select: {
          id: true,
          claimNo: true,
          status: true,
          closedAt: true,
          createdById: true,
          partName: true,
          internalPartNo: true,
          ncDetail: { select: { name: true } },
        },
      },
      responsibleDept: { select: { code: true, name: true } },
      userHeadVerifier: { select: { name: true, jobTitle: true } },
      cftMembers: { include: { department: { select: { code: true, name: true } } } },
      initialDocuments: { include: { initialDocument: { select: { name: true } } } },
      sections: { include: { filledBy: { select: { name: true } } } },
      verifications: {
        include: { verifier: { select: { name: true, jobTitle: true } } },
        orderBy: { decidedAt: "asc" },
      },
    },
  });

  /*
   * Tautan lama tetap hidup.
   *
   * Rute ini dulu berkunci **id klaim**, dan id itu sudah tersebar: di email notifikasi
   * yang terlanjur terkirim, di bookmark orang, dan di tautan yang ditempel pada chat
   * grup. Mengubah kuncinya tanpa jalan kembali akan membuat semuanya berakhir di
   * halaman "tidak ditemukan" — dan yang menerimanya tidak akan menyimpulkan "kuncinya
   * berubah", melainkan "CPAR-nya hilang".
   */
  if (!cpar) {
    const siblings = await db.cpar.findMany({
      where: { claimId: id },
      select: { id: true },
      orderBy: { issuedAt: "asc" },
    });

    if (siblings.length === 0) notFound();

    // Satu CPAR: langsung ke sana, persis seperti dulu. Lebih dari satu: tautan lama
    // tidak lagi menyebut CPAR yang mana, jadi dibawa ke halaman klaim yang memuat
    // daftarnya — menebak salah satunya justru menyesatkan.
    redirect(siblings.length === 1 ? `/cpar/${siblings[0].id}` : `/claims/${id}`);
  }

  const context: ClaimContext = toClaimContext({
    status: cpar.claim.status,
    createdById: cpar.claim.createdById,
    cpars: [
      {
        id: cpar.id,
        responsibleDeptId: cpar.responsibleDeptId,
        // Penunjukan ikut dibawa: tanpa ini, verifier yang ditunjuk tetapi tidak
        // memegang role USER_HEAD akan ditolak penjaga izin sebelum kapasitasnya
        // sempat dihitung.
        userHeadVerifierId: cpar.userHeadVerifierId,
        cftMembers: cpar.cftMembers,
      },
    ],
  });

  if (!canViewClaim(user, context)) forbidden();

  const [problem, otherEvidence, documents] = await Promise.all([
    // Deskripsi problem dibaca dari klaimnya, bukan dari CPAR-nya.
    loadProblemDescription(cpar.claimId),
    db.attachment.findMany({
      where: { entityType: OTHER_EVIDENCE_ENTITY, entityId: cpar.id },
      include: { uploadedBy: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.generatedDocument.findMany({
      // Dokumen lembar CPAR ini, bukan seluruh lembar CPAR klaimnya.
      where: { cparId: cpar.id, kind: "CPAR" },
      orderBy: [{ cycle: "desc" }, { version: "desc" }],
    }),
  ]);

  const sections: SectionView[] = SECTION_ORDER.map((key) => {
    const record = cpar.sections.find((section) => section.key === key);

    return {
      key,
      content: record?.content ?? null,
      isRequired: record?.isRequired ?? true,
      data: record?.data,
      revisionNote: record?.revisionNote ?? null,
      lockedAt: record?.lockedAt ?? null,
      filledByName: record?.filledBy?.name ?? null,
      filledAt: record?.filledAt ?? null,
      canFill: canFillSection(user, key, context),
    };
  });

  const verifications: VerificationView[] = cpar.verifications.map((entry) => ({
    id: entry.id,
    role: entry.role,
    decision: entry.decision,
    comment: entry.comment,
    targetSections: readEnumList(entry.targetSections, CparSectionKey),
    cycle: entry.cycle,
    decidedAt: entry.decidedAt,
    verifierName: entry.verifier.name,
    verifierJobTitle: entry.verifier.jobTitle,
  }));

  const sectionRow = (key: string) => cpar.sections.find((entry) => entry.key === key);
  const actionPlans = {
    PERMANENT_COUNTERMEASURE: readActionPlan(sectionRow("PERMANENT_COUNTERMEASURE")?.data),
    STANDARDIZATION_HORIZONTAL: readActionPlan(sectionRow("STANDARDIZATION_HORIZONTAL")?.data),
  } as const;

  // Evidence per baris disaring juga dengan claimId: penanda baris datang dari kolom
  // Json, dan penanda milik klaim lain tidak boleh memanggil berkas klaim itu ke sini.
  const [people, actionItemFiles, documentFiles] = await Promise.all([
    db.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        jobTitle: true,
        department: { select: { code: true } },
      },
      orderBy: [{ name: "asc" }],
    }),
    db.attachment.findMany({
      where: {
        entityType: ACTION_ITEM_ENTITY,
        entityId: { in: Object.values(actionPlans).flatMap((plan) => [...itemIds(plan)]) },
        claimId: cpar.claimId,
      },
      include: { uploadedBy: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.attachment.findMany({
      where: {
        entityType: INITIAL_DOCUMENT_ENTITY,
        entityId: { in: cpar.initialDocuments.map((entry) => entry.initialDocumentId) },
        claimId: cpar.claimId,
      },
      include: { uploadedBy: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const picOptions: PicOption[] = people.map((person) => ({
    id: person.id,
    name: person.name,
    jobTitle: person.jobTitle,
    departmentCode: person.department?.code ?? null,
  }));

  const actionItemEvidence: Record<string, ItemEvidence[]> = {};
  for (const file of actionItemFiles) {
    (actionItemEvidence[file.entityId] ??= []).push({
      id: file.id,
      originalName: file.originalName,
      url: `/api/files/${file.path}`,
      uploadedByName: file.uploadedBy.name,
      uploadedAt: file.createdAt,
    });
  }

  const documentFilesById: Record<string, RequestedDocumentFile[]> = {};
  for (const file of documentFiles) {
    (documentFilesById[file.entityId] ??= []).push({
      id: file.id,
      originalName: file.originalName,
      url: `/api/files/${file.path}`,
      uploadedByName: file.uploadedBy.name,
      uploadedAt: file.createdAt,
    });
  }

  const requestedDocuments: RequestedDocument[] = cpar.initialDocuments.map((entry) => ({
    initialDocumentId: entry.initialDocumentId,
    name: entry.initialDocument.name,
    picId: entry.picId,
    fulfilledAt: entry.fulfilledAt,
    files: documentFilesById[entry.initialDocumentId] ?? [],
  }));

  const temporaryAction = readTemporaryAction(sectionRow("TEMPORARY_ACTION")?.data);
  const processFlow = readProcessFlow(sectionRow("PROCESS_FLOW")?.data);
  const rootCause = {
    ROOT_CAUSE_OCCURRENCE: readRootCause(sectionRow("ROOT_CAUSE_OCCURRENCE")?.data),
    ROOT_CAUSE_OUTFLOW: readRootCause(sectionRow("ROOT_CAUSE_OUTFLOW")?.data),
  } as const;

  // Kepala ikan memakai masalah mutu dari klaim bila belum ditulis sendiri, sehingga
  // diagramnya tidak pernah dimulai dari kotak kosong.
  const rootCauseEditor = (
    sectionKey: "ROOT_CAUSE_OCCURRENCE" | "ROOT_CAUSE_OUTFLOW",
    defaultProblem: string,
  ) => (
    <RootCauseEditor
      cparId={id}
      sectionKey={sectionKey}
      value={rootCause[sectionKey]}
      canFill={canFillSection(user, sectionKey, context)}
      locked={sectionRow(sectionKey)?.lockedAt !== null}
      defaultProblem={defaultProblem}
      legacyText={
        rootCause[sectionKey].factors.length === 0
          ? (sectionRow(sectionKey)?.content ?? null)
          : null
      }
    />
  );

  // Kedua section daftar tindakan memakai editor yang sama; yang berbeda hanya
  // kata-katanya, dan itu ditentukan komponennya dari sectionKey.
  const actionPlanEditor = (sectionKey: ActionPlanSectionKey) => (
    <ActionPlanEditor
      cparId={id}
      sectionKey={sectionKey}
      value={actionPlans[sectionKey]}
      people={picOptions}
      evidence={actionItemEvidence}
      canFill={canFillSection(user, sectionKey, context)}
      canUploadEvidence={can(user, "cpar.evidence.upload", context)}
      locked={sectionRow(sectionKey)?.lockedAt !== null}
      legacyText={
        actionPlans[sectionKey].items.length === 0
          ? (sectionRow(sectionKey)?.content ?? null)
          : null
      }
    />
  );

  const progress = verificationProgress(verifications, cpar.cycle);

  // Dua syarat submit final, dihitung di sini supaya kartu di bawah menyebutkan
  // keduanya sebelum tombolnya ditekan — bukan hanya sesudahnya lewat pop-up.
  const missingSections = missingSectionLabels(sections);
  const missingEvidence = missingEvidenceLabels([
    ...requestedDocuments.map((document) => ({
      sectionLabel: "Initial Document Request",
      title: document.name,
      fileCount: document.files.length,
    })),
    ...ACTION_PLAN_SECTIONS.flatMap((key) =>
      actionPlans[key].items.map((item) => ({
        sectionLabel: SECTION_LABEL[key],
        title: item.action,
        fileCount: (actionItemEvidence[item.id ?? ""] ?? []).length,
      })),
    ),
  ]);
  const missing = [...missingSections, ...missingEvidence];

  const canSubmit = can(user, "cpar.submitFinal", context);
  // Seluruh kapasitas yang dipegang, bukan satu. QA Dept. Head yang sekaligus ditunjuk
  // sebagai User Dept. Head memutuskan dua kali — sekali atas nama tiap kapasitas — dan
  // kunci unik Verification memang (cpar, role, cycle), bukan (cpar, orang, cycle).
  const heldCapacities = can(user, "cpar.verify", context)
    ? verifierCapacities(user, cpar)
    : [];
  const pendingCapacities = heldCapacities.filter(
    (role) => !verifications.some((entry) => entry.role === role && entry.cycle === cpar.cycle),
  );
  const capacity = heldCapacities[0] ?? null;
  const alreadyDecided = heldCapacities.length > 0 && pendingCapacities.length === 0;

  const overdue = cpar.dueDate < new Date() && !cpar.submittedAt;
  const underVerification = cpar.claim.status === "CPAR_UNDER_VERIFICATION";

  /**
   * Mengapa pembaca ini tidak melihat tombol keputusan.
   *
   * Ada dua sebab yang di layar tampak sama — rantai verifikasi tanpa tombol apa pun.
   * Yang satu "Anda memang bukan verifier", yang lain "Anda verifier, tetapi bukan untuk
   * CPAR ini". Keduanya benar menolak, tetapi hanya yang kedua yang membingungkan: orang
   * itu memegang jabatan yang namanya tercetak di daftar, dan tetap tidak bisa berbuat.
   */
  const holdsVerifierRole = requiredVerifiers().some((role) => user.roles.includes(role));
  const verifierNote =
    underVerification && !capacity && holdsVerifierRole
      ? `Anda membuka CPAR ini sebagai ${user.roles.includes("USER_HEAD") ? "Dept. Head" : "verifier"}, ` +
        `tetapi kapasitas User Dept. Head pada CPAR ini ditunjuk saat CPAR diterbitkan` +
        `${cpar.userHeadVerifier ? ` dan dipegang ${cpar.userHeadVerifier.name}` : " dan belum terisi"}. ` +
        `Satu CPAR hanya memerlukan satu keputusan untuk kapasitas itu, bukan satu dari ` +
        `setiap departemen yang terlibat.`
      : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-nid-orange-700">{cpar.cparNo}</h1>
            <p className="text-sm text-muted-foreground">
              <Link href={`/claims/${cpar.claim.id}`} className="tabular hover:underline">
                {cpar.claim.claimNo}
              </Link>{" "}
              · {cpar.claim.partName} · {cpar.claim.internalPartNo}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              status={cpar.claim.status}
              closure={closureTiming(cpar.claim.closedAt, cpar.dueDate)}
              showHint
            />
            <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium">
              Siklus {cpar.cycle}
            </span>

            {/*
              Menautkan ke halaman cetaknya, bukan memanggil pembuat PDF di server:
              halaman itu dirender peramban yang sedang dipakai, jadi tidak perlu
              Chromium di server dan hasilnya keluar seketika. Selama CPAR belum
              disetujui seluruh verifier, lembarnya keluar berwatermark DRAFT — itu
              ditentukan halaman cetaknya sendiri, bukan tombol ini.
            */}
            {can(user, "cpar.print", context) ? (
              <Button asChild variant="outline" size="sm">
                <a href={`/print/cpar/${id}?autoprint=1`} target="_blank" rel="noopener">
                  <Printer aria-hidden />
                  Print CPAR
                </a>
              </Button>
            ) : null}
          </div>
        </div>

        <Card>
          <CardContent className="p-4">
            <StatusRail status={cpar.claim.status} cycle={cpar.cycle} />
          </CardContent>
        </Card>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Penanggung jawab</CardTitle>
          <CardDescription>
            Ditetapkan saat CPAR diterbitkan. Kapasitas User Dept. Head pada rantai verifikasi
            dipegang satu orang yang ditunjuk dari departemen penanggung jawab.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <Row
            label="Responsibility"
            value={cpar.responsibilityType === "CFT" ? "Cross Functional Team" : "User Department"}
          />
          <Row
            label={
              cpar.responsibilityType === "CFT" ? "Main Responsible Department" : "Departemen"
            }
            value={`${cpar.responsibleDept.code} — ${cpar.responsibleDept.name}`}
          />
          <Row
            label="User Dept. Head (verifier)"
            value={
              cpar.userHeadVerifier
                ? `${cpar.userHeadVerifier.name} — ${cpar.userHeadVerifier.jobTitle}`
                : "Belum ditunjuk"
            }
          />
          <Row
            label="Anggota CFT"
            value={
              cpar.cftMembers.length > 0
                ? cpar.cftMembers.map((member) => member.department.code).join(", ")
                : "—"
            }
          />
          <Row label="Diterbitkan" value={formatDateTime(cpar.issuedAt)} />
          <div className="sm:col-span-2">
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              Tenggat pengisian
            </dt>
            <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-sm">
              <CalendarClock aria-hidden className="size-4 text-muted-foreground" />
              {formatDate(cpar.dueDate)}
              {overdue ? (
                <span className="rounded-full bg-[var(--status-danger-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-danger)]">
                  Lewat tenggat
                </span>
              ) : null}
            </dd>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Initial Document Request</CardTitle>
          <CardDescription>
            Dokumen yang diminta dilampirkan bersama CPAR, beserta orang yang diminta
            melengkapinya.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InitialDocuments
            cparId={id}
            documents={requestedDocuments}
            people={picOptions}
            canAssign={can(user, "cpar.section.fill", context)}
            canUpload={can(user, "cpar.evidence.upload", context)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Section CPAR</CardTitle>
          <CardDescription>
            Tujuh section, masing-masing dapat diisi oleh role tertentu. Section yang bukan bagian
            Anda tetap terbaca agar pengisian saling nyambung.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SectionEditor
            cparId={id}
            sections={sections}
            lockReason={underVerification ? "VERIFYING" : "APPROVED"}
            derived={{
              PROBLEM_DESCRIPTION: <ProblemDescriptionPanel problem={problem} />,
              TEMPORARY_ACTION: (
                <TemporaryActionEditor
                  cparId={id}
                  value={temporaryAction}
                  canFill={canFillSection(user, "TEMPORARY_ACTION", context)}
                  locked={sectionRow("TEMPORARY_ACTION")?.lockedAt !== null}
                  legacyText={
                    temporaryAction.entries.length === 0
                      ? (sectionRow("TEMPORARY_ACTION")?.content ?? null)
                      : null
                  }
                />
              ),
              ROOT_CAUSE_OCCURRENCE: rootCauseEditor(
                "ROOT_CAUSE_OCCURRENCE",
                `${problem.ncDetail ?? "Cacat"} — mengapa terbentuk`,
              ),
              ROOT_CAUSE_OUTFLOW: rootCauseEditor(
                "ROOT_CAUSE_OUTFLOW",
                `${problem.ncDetail ?? "Cacat"} — mengapa lolos`,
              ),
              PERMANENT_COUNTERMEASURE: actionPlanEditor("PERMANENT_COUNTERMEASURE"),
              STANDARDIZATION_HORIZONTAL: actionPlanEditor("STANDARDIZATION_HORIZONTAL"),
              PROCESS_FLOW: (
                <ProcessFlowEditor
                  cparId={id}
                  value={processFlow}
                  canFill={canFillSection(user, "PROCESS_FLOW", context)}
                  locked={sectionRow("PROCESS_FLOW")?.lockedAt !== null}
                  legacyText={
                    processFlow.steps.length === 0
                      ? (sectionRow("PROCESS_FLOW")?.content ?? null)
                      : null
                  }
                />
              ),
            }}
          />
        </CardContent>
      </Card>

      {/*
        Evidence yang diminta menempel pada bagian yang memintanya; yang tidak diminta
        siapa pun berkumpul di sini dengan nama yang ditentukan pengunggahnya. Kartu ini
        selalu tampil, juga saat kosong — bagian yang hanya muncul setelah ada isinya
        tidak pernah ditemukan oleh orang yang hendak mengisinya.
      */}
      <Card>
        <CardHeader>
          <CardTitle>Other Supporting Evidence</CardTitle>
          <CardDescription>
            Berkas pendukung di luar yang diminta CPAR — foto, hasil pengukuran, atau
            korespondensi. Beri nama yang menjelaskan isinya, lalu lampirkan berkasnya.
            Bagian ini tidak menahan submit final.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OtherEvidence
            cparId={id}
            canUpload={can(user, "cpar.evidence.upload", context)}
            files={otherEvidence.map(
              (file): OtherEvidenceFile => ({
                id: file.id,
                name: file.caption,
                originalName: file.originalName,
                url: `/api/files/${file.path}`,
                uploadedByName: file.uploadedBy.name,
                uploadedAt: file.createdAt,
              }),
            )}
          />
        </CardContent>
      </Card>

      {canSubmit ? (
        <Card>
          <CardHeader>
            <CardTitle>Submit final report</CardTitle>
            <CardDescription>
              {missing.length === 0
                ? "Seluruh section wajib terisi dan seluruh evidence sudah dilampirkan. Mengirim CPAR mengunci isinya dan membuka rantai verifikasi."
                : [
                    missingSections.length > 0
                      ? `${missingSections.length} section wajib masih kosong`
                      : null,
                    missingEvidence.length > 0
                      ? `${missingEvidence.length} evidence belum dilampirkan`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SubmitFinal cparId={id} cparNo={cpar.cparNo} />
          </CardContent>
        </Card>
      ) : null}

      {cpar.submittedAt ? (
        <Card>
          <CardHeader>
            <CardTitle>Rantai verifikasi</CardTitle>
            <CardDescription>
              CPAR disetujui hanya bila keempat kapasitas di bawah menyatakan Verified pada siklus
              yang sama. Satu Needs revision membuka siklus baru dan verifikasi diulang.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <VerificationChain
              required={requiredVerifiers()}
              verifications={verifications}
              cycle={cpar.cycle}
              responsibleDept={cpar.responsibleDept.code}
              userHead={cpar.userHeadVerifier}
              note={verifierNote}
            />

            {underVerification
              ? pendingCapacities.map((role) => (
                  <div key={role} className="border-t border-nid-border pt-6">
                    <VerificationPanel cparId={id} capacity={role} />
                  </div>
                ))
              : null}

            {underVerification && capacity && alreadyDecided ? (
              <p className="border-t border-nid-border pt-4 text-sm text-muted-foreground">
                Keputusan Anda pada siklus {cpar.cycle} sudah tercatat. Menunggu{" "}
                {progress.pending.length} kapasitas lain.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {verifications.some((entry) => entry.cycle < cpar.cycle) ? (
        <Card>
          <CardHeader>
            <CardTitle>Riwayat siklus</CardTitle>
            <CardDescription>
              Keputusan siklus sebelumnya tidak pernah dihapus — inilah alasan CPAR ini berbentuk
              seperti sekarang.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <VerificationHistory verifications={verifications} cycle={cpar.cycle} />
          </CardContent>
        </Card>
      ) : null}

      {documents.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Dokumen CPAR</CardTitle>
            <CardDescription>
              Dicetak per siklus. Lembar sebelum approval diberi watermark DRAFT.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-nid-border">
              {documents.map((document) => (
                <li
                  key={document.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 first:pt-0"
                >
                  <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />

                  <a
                    href={`/api/files/${document.path}`}
                    target="_blank"
                    rel="noopener"
                    className="text-sm font-medium text-nid-orange-700 hover:underline"
                  >
                    {DOCUMENT_TITLE.CPAR}
                  </a>

                  <span className="text-xs tabular text-muted-foreground">
                    siklus {document.cycle} · v{document.version}
                  </span>

                  {document.isDraft ? (
                    <span className="rounded-full bg-[var(--status-draft-bg)] px-2 py-0.5 text-[11px] text-[var(--status-draft)]">
                      DRAFT
                    </span>
                  ) : null}

                  <span className="ml-auto text-xs tabular text-muted-foreground">
                    {formatDateTime(document.generatedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm">{value || "—"}</dd>
    </div>
  );
}

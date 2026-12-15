import type { ReactNode } from "react";
import type { Metadata } from "next";

import type { CparStatus } from "@/generated/prisma/enums";
import Image from "next/image";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { ClipboardCheck, ClipboardList, PencilLine, Printer, SquareArrowOutUpRight, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DueChip } from "@/components/shared/due-chip";
import { ClaimPackageDialog } from "@/components/claim/claim-package-dialog";
import { CparStageBadge } from "@/components/shared/cpar-stage-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { closureTiming } from "@/config/claim-status";
import { StatusRail } from "@/components/shared/status-rail";
import { ClaimTimeline, type TimelineEntry } from "@/components/claim/claim-timeline";
import { ClaimDocuments } from "@/components/claim/claim-documents";
import { CancelCpar } from "@/components/claim/cancel-cpar";
import { pdfAvailability } from "@/lib/pdf";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { draftLabel } from "@/lib/numbering";
import { isDerivedSection, isRetiredSection, missingRequiredSections } from "@/lib/cpar";
import { claimStatusFor, leadCpar } from "@/lib/cpar-stage";
import { can, canViewClaim, toClaimContext } from "@/lib/permissions";
import { getPortalUser } from "@/lib/session";
import { loadPackageContents } from "@/server/claim-package";

export const metadata: Metadata = {
  title: "Claim detail",
};

const TYPE_LABEL: Record<string, string> = {
  OFFICIAL: "Official",
  NON_OFFICIAL: "Non-Official",
  INFORMATION_ONLY: "Information Only",
};

const SHIFT_LABEL: Record<string, string> = { MORNING: "Morning", NIGHT: "Night" };

const FAILURE_PLACE_LABEL: Record<string, string> = {
  REGULAR: "Regular",
  DOMESTIC: "Domestic",
  EXPORT: "Export",
  SERVICE_PART: "Service Part",
};

const ORIGIN_LABEL: Record<string, string> = {
  NID: "NID",
  PASSTHROUGH: "Passthrough",
  VENDOR_SUBCON: "Vendor / Sub-Contractor",
};

const OCCURRENCE_LABEL: Record<string, string> = {
  FIRST_TIME: "First Time",
  SECOND_TIME: "Second Time",
  THIRD_OR_MORE: "Third or More",
};

export default async function ClaimDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getPortalUser();

  const claim = await db.claim.findUnique({
    where: { id },
    include: {
      parts: { orderBy: { side: "asc" } },
      productCategory: true,
      ncDetail: true,
      customer: true,
      createdBy: { select: { name: true, jobTitle: true } },
      reviewedBy: { select: { name: true, jobTitle: true } },
      ignoredBy: { select: { name: true, jobTitle: true } },
      cpars: {
        /*
         * Satu-satunya include `cpars` yang sengaja **tidak** menyaring yang dibatalkan.
         *
         * Nomor CPAR tidak pernah dipakai ulang, jadi pembatalan meninggalkan lubang
         * permanen pada urutan nomor; kartu ini tempat lubang itu dijelaskan. Setelah
         * ADR 0002 penyaringan berjalan sendiri pada tiap relasi, jadi pengecualiannya
         * harus ditulis — `deletedAt: undefined` bertipe sah dan terbaca sebagai
         * pernyataan, bukan kelalaian yang kebetulan bekerja.
         * Lihat docs/adr/0003-cpar-dibatalkan-tetap-terlihat.md.
         */
        where: { deletedAt: undefined },
        orderBy: { issuedAt: "asc" },
        select: {
          id: true,
          cparNo: true,
          cancelledAt: true,
          cancelReason: true,
          cancelledBy: { select: { name: true, jobTitle: true } },
          cycle: true,
          status: true,
          responsibilityType: true,
          issuedAt: true,
          dueDate: true,
          submittedAt: true,
          approvedAt: true,
          closedAt: true,
          responsibleDeptId: true,
          responsibleDept: { select: { code: true, name: true } },
          userHeadVerifier: { select: { name: true, jobTitle: true } },
          // Departemennya ikut dimuat, bukan hanya id-nya: kartu ini menyebut anggota
          // CFT dengan nama, dan id departemen tidak berarti apa pun bagi pembacanya.
          cftMembers: { select: { departmentId: true, department: { select: { code: true } } } },
          // Dipakai menghitung kemajuan pengisian, dengan definisi yang sama persis
          // dengan gerbang submit final — karena itu `content` dan `data` ikut dimuat,
          // bukan hanya `filledAt`: section terstruktur (5 Why, action plan) menyimpan
          // isinya di kolom Json.
          sections: { select: { key: true, content: true, data: true, isRequired: true } },
        },
      },
    },
  });

  if (!claim) notFound();

  /*
   * CPAR yang dibatalkan hanya hidup di kartunya.
   *
   * Konteks izin, lead CPAR, dan label tombol semuanya memakai daftar ini. Memberi mereka
   * daftar lengkapnya akan membuat departemen yang CPAR-nya sudah dibatalkan tetap lolos
   * `canViewClaim` — kebocoran izin yang sama dengan yang ditutup pada `visibleClaimsWhere`.
   */
  const liveCpars = claim.cpars.filter((entry) => entry.cancelledAt === null);

  const context = toClaimContext({ ...claim, cpars: liveCpars });

  /*
   * CPAR yang paling perlu diperhatikan: yang paling tertinggal.
   *
   * Dipakai kartu tenggat dan rel status di kepala halaman, yang keduanya hanya punya
   * ruang untuk satu angka. Memilih yang pertama terbit akan membuat kepala halaman
   * menyatakan "selesai" sementara CPAR kedua masih berjalan — dan yang paling
   * tertinggal itu pula yang menentukan status klaimnya (lihat `server/claim-status.ts`),
   * jadi kepala halaman dan badge statusnya bercerita tentang CPAR yang sama.
   */
  const lead = leadCpar(liveCpars);

  if (!canViewClaim(user, context)) forbidden();

  // Urut maju, searah dengan status rail di atas halaman — klaim dibaca dari awal
  // perjalanannya, bukan dari peristiwa terakhir.
  const audit = await db.auditLog.findMany({
    where: { claimId: id },
    orderBy: { createdAt: "asc" },
    include: { actor: { select: { name: true, jobTitle: true } } },
  });

  const entries: TimelineEntry[] = audit.map((row) => ({
    id: row.id,
    action: row.action,
    actorName: row.actor?.name ?? null,
    actorJobTitle: row.actor?.jobTitle ?? null,
    fromStatus: row.fromStatus,
    toStatus: row.toStatus,
    createdAt: row.createdAt,
    comment:
      row.payloadDiff && typeof row.payloadDiff === "object" && "comment" in row.payloadDiff
        ? String((row.payloadDiff as { comment: unknown }).comment)
        : null,
  }));

  const partIds = claim.parts.map((part) => part.id);
  const [attachments, documents] = await Promise.all([
    db.attachment.findMany({
      where: { entityType: "ClaimPart", entityId: { in: partIds } },
      orderBy: { createdAt: "asc" },
    }),
    db.generatedDocument.findMany({
      where: { claimId: id },
      orderBy: [{ kind: "asc" }, { version: "desc" }],
    }),
  ]);

  const ignorationEvidence =
    claim.status === "IGNORED"
      ? await db.attachment.findMany({
          where: { entityType: "ClaimIgnoration", entityId: id },
          orderBy: { createdAt: "asc" },
        })
      : [];

  // Satu tombol untuk dua hak: `claim.update` pada draft, `claim.amend` setelah terbit.
  const canEdit = can(user, "claim.update", context) || can(user, "claim.amend", context);

  /**
   * Cetak lembar klaim.
   *
   * Menautkan ke halaman cetaknya, bukan memanggil pembuat PDF di server. Dua sebabnya:
   * halaman itu dirender peramban yang sedang dipakai, jadi tidak perlu Chromium di
   * server — di Termux tidak ada — dan hasilnya keluar seketika tanpa menunggu antrean
   * pencetakan. `authorizePrint` menerima sesi pengguna, jadi tautannya tidak butuh token.
   *
   * Draft tidak ditawari: isinya baru lengkap setelah submit, dan lembar yang penuh "—"
   * hanya membuang kertas.
   */
  const canPrintSheets = can(user, "claim.export", context) && claim.status !== "DRAFT";
  const canPackage = can(user, "claim.package", context);

  // Isi paket hanya dibaca bila tombolnya memang digambar: ia menyisir seluruh lampiran
  // dan dokumen klaim, dan halaman ini dibuka jauh lebih sering daripada paketnya diunduh.
  const packageContents = canPackage ? await loadPackageContents(claim.id) : null;
  const canReview = can(user, "claim.review.approve", context);
  // Action Button A (§6 Modul 2) muncul hanya pada klaim yang sudah terbit, dan
  // Action Button B begitu CPAR ada — keduanya mengikuti matriks izin, bukan ditebak.
  const canFollowUp = can(user, "claim.followUp", context);
  const canIgnore = can(user, "claim.ignore", context);
  const canOpenCpar = can(user, "cpar.view", context) && lead !== null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-nid-orange-700">
              {claim.claimNo ?? draftLabel(claim.id)}
            </h1>
            <p className="text-sm text-muted-foreground">
              {claim.type ? TYPE_LABEL[claim.type] : "Tipe belum dipilih"} · dibuat{" "}
              {claim.createdBy.name} · {formatDate(claim.createdAt)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <DueChip
              dueDate={lead?.dueDate}
              now={new Date()}
              settled={lead?.submittedAt != null}
            />

            <StatusBadge
              status={claim.status}
              closure={closureTiming(claim.closedAt, lead?.dueDate)}
              showHint
            />

            {canEdit ? (
              <Button asChild variant="outline">
                <Link href={`/claims/${claim.id}/edit`}>
                  <PencilLine aria-hidden />
                  Edit claim information
                </Link>
              </Button>
            ) : null}

            {canPrintSheets ? (
              <>
                <Button asChild variant="outline">
                  <a href={`/print/bad-news/${claim.id}?autoprint=1`} target="_blank" rel="noopener">
                    <Printer aria-hidden />
                    Print Bad News Information
                  </a>
                </Button>

                <Button asChild variant="outline">
                  <a href={`/print/quick-info/${claim.id}?autoprint=1`} target="_blank" rel="noopener">
                    <Printer aria-hidden />
                    Print Quick Information
                  </a>
                </Button>
              </>
            ) : null}

            {canPackage && packageContents ? (
              <ClaimPackageDialog
                claimId={claim.id}
                documentCount={packageContents.documents.length}
                missingDocuments={packageContents.missingDocuments}
                groups={packageContents.groups.map((group) => ({
                  folder: group.folder,
                  items: group.items.map((item) => ({
                    id: item.id,
                    label: item.label,
                    originalName: item.originalName,
                    sizeBytes: item.sizeBytes,
                    uploadedByName: item.uploadedByName,
                  })),
                }))}
              />
            ) : null}

            {canReview ? (
              <Button asChild>
                <Link href={`/claims/${claim.id}/review`}>
                  <ClipboardCheck aria-hidden />
                  Review claim information
                </Link>
              </Button>
            ) : null}

            {canIgnore ? (
              <Button asChild variant="outline">
                <Link href={`/claims/${claim.id}/ignore`}>
                  <XCircle aria-hidden />
                  Ignore claim
                </Link>
              </Button>
            ) : null}

            {canFollowUp ? (
              <Button asChild variant={liveCpars.length > 0 ? "outline" : "default"}>
                <Link href={`/claims/${claim.id}/follow-up`}>
                  <SquareArrowOutUpRight aria-hidden />
                  {/* Label berubah begitu CPAR pertama ada: "Claim follow up" pada klaim
                      yang sudah punya CPAR terbaca seperti tombol yang salah tekan. */}
                  {liveCpars.length > 0 ? "Terbitkan CPAR lagi" : "Claim follow up"}
                </Link>
              </Button>
            ) : null}

            {canOpenCpar ? (
              <Button asChild>
                <Link href={`/cpar/${lead?.id ?? ""}`}>
                  <ClipboardList aria-hidden />
                  CPAR form
                </Link>
              </Button>
            ) : null}
          </div>
        </div>

        <Card>
          <CardContent className="p-4">
            <StatusRail status={claim.status} cycle={lead?.cycle} />
          </CardContent>
        </Card>
      </header>

      {claim.status === "REVISION_REQUESTED" && claim.reviewComment ? (
        <div className="rounded-xl border border-nid-border bg-[var(--status-pending-bg)] p-4 text-sm">
          <p className="font-medium text-[var(--status-pending)]">
            Permintaan revisi dari {claim.reviewedBy?.name ?? "QA Dept. Head"}
          </p>
          <p className="mt-1 whitespace-pre-line">{claim.reviewComment}</p>
          <p className="mt-2 text-xs text-muted-foreground">{formatDateTime(claim.reviewedAt)}</p>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Claim Info</CardTitle>
          <CardDescription>Isi Bad News Information Form.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <Row label="Date of occurrence" value={`${formatDate(claim.dateOfOccurrence)}${claim.shiftOfOccurrence ? ` · ${SHIFT_LABEL[claim.shiftOfOccurrence]}` : ""}`} />
          <Row label="Date of received" value={`${formatDate(claim.dateOfReceived)}${claim.shiftOfReceived ? ` · ${SHIFT_LABEL[claim.shiftOfReceived]}` : ""}`} />
          <Row label="Failure place" value={`${claim.failurePlace || "—"}${claim.failurePlaceType ? ` · ${FAILURE_PLACE_LABEL[claim.failurePlaceType]}` : ""}`} />
          <Row label="Customer" value={claim.customer?.name ?? "—"} />
          <Row label="Contact person" value={claim.contactPerson} />
          <Row label="Contact email" value={claim.contactEmail} />
          <Row label="Contact phone" value={claim.contactPhone} />
          <Row label="Part name" value={claim.partName} />
          <Row label="Internal part no." value={claim.internalPartNo} />
          <Row label="Customer part no." value={claim.customerPartNo} />
          <Row label="Product category" value={claim.productCategory?.name ?? "—"} />
          <Row label="Occurrence" value={claim.occurrence ? OCCURRENCE_LABEL[claim.occurrence] : "—"} />
          <Row
            label="Production place"
            value={
              claim.originPlantType
                ? `${ORIGIN_LABEL[claim.originPlantType]}${claim.originPlantDetail ? ` — ${claim.originPlantDetail}` : ""}`
                : "—"
            }
          />
          <Row label="Non-conformance detail" value={claim.ncDetail?.name ?? "—"} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Abnormal Description</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <Row label="Abnormal information source" value={claim.abnormalSource} />
          <Row label="Suspected process line" value={claim.suspectedProcessLine} />
          <Row label="Lot no." value={claim.lotNo} />
          <Row label="Kanban no." value={claim.kanbanNo} />
          <Row label="Injection date" value={formatDate(claim.injectionDate)} />
          <Row label="Assembly date" value={formatDate(claim.assemblyDate)} />
          <Row label="Delivery date" value={formatDate(claim.deliveryDate)} />
          <div className="sm:col-span-2">
            <Row label="Quality problem" value={claim.qualityProblem} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Parts &amp; Photos</CardTitle>
          <CardDescription>Perbandingan part standard dan part aktual.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-2">
          {claim.parts.map((part) => {
            const photos = attachments.filter((attachment) => attachment.entityId === part.id);

            return (
              <div key={part.id} className="space-y-3 rounded-xl border border-nid-border p-4">
                <h3 className="font-display text-sm font-semibold">
                  {part.side === "STANDARD" ? "Standard Part" : "Actual"}
                </h3>

                {photos.length > 0 ? (
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {photos.map((photo) => (
                      <li key={photo.id} className="overflow-hidden rounded-lg border border-nid-border">
                        <Image
                          src={`/api/files/${photo.path}`}
                          alt={photo.caption ?? photo.originalName}
                          width={320}
                          height={240}
                          unoptimized
                          className="aspect-[4/3] w-full bg-secondary object-contain"
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">Belum ada foto.</p>
                )}

                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  <Row label="Part name" value={part.partName} />
                  <Row label="NID part no." value={part.nidPartNo} />
                  <Row
                    label="Qty"
                    value={Number(part.qty) > 0 ? `${Number(part.qty)} ${part.qtyUnit === "BOX" ? "Box" : "Pcs"}` : "—"}
                  />
                  <Row label="Photo description" value={part.photoCaption ?? "—"} />
                  <Row label="Dimension item" value={part.dimensionItem ?? "—"} />
                  <Row label="Appearance item" value={part.appearanceItem ?? "—"} />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {claim.cpars.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>CPAR</CardTitle>
            <CardDescription>
              {claim.cpars.length === 1
                ? "Penetapan penanggung jawab penanganan klaim ini."
                : `${claim.cpars.length} CPAR diterbitkan untuk klaim ini, masing-masing ` +
                  "berjalan sendiri: nomor, pengisian, verifikasi, dan pemantauannya terpisah."}
              {claim.cpars.length !== liveCpars.length
                ? " Yang dibatalkan tetap ditampilkan beserta alasannya; nomornya tidak dipakai ulang."
                : null}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {claim.cpars.map((entry) => {
              /*
               * CPAR yang dibatalkan punya bentuknya sendiri, dan berhenti di sini.
               *
               * Bukan sekadar badge yang berbeda: kemajuan pengisian, tenggat, dan tombol
               * di bawah semuanya bercerita tentang pekerjaan yang sedang berjalan.
               * Menampilkannya pada lembar yang sudah dibatalkan berarti mengundang orang
               * mengerjakan sesuatu yang sudah tidak ada.
               */
              if (entry.cancelledAt !== null) {
                return (
                  <div
                    key={entry.id}
                    className="rounded-md border border-dashed bg-muted/40 p-4"
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="font-medium tabular text-muted-foreground line-through">
                        {entry.cparNo}
                      </span>
                      <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
                        Dibatalkan
                      </span>
                      <span className="text-xs text-muted-foreground">Siklus {entry.cycle}</span>
                    </div>

                    <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                      <Row
                        label={
                          entry.responsibilityType === "CFT"
                            ? "Main responsible department"
                            : "Departemen penanggung jawab"
                        }
                        value={`${entry.responsibleDept.code} — ${entry.responsibleDept.name}`}
                      />
                      <Row label="Diterbitkan" value={formatDate(entry.issuedAt)} />
                      <Row label="Dibatalkan" value={formatDateTime(entry.cancelledAt)} />
                      <Row
                        label="Dibatalkan oleh"
                        value={
                          entry.cancelledBy
                            ? `${entry.cancelledBy.name}${entry.cancelledBy.jobTitle ? ` — ${entry.cancelledBy.jobTitle}` : ""}`
                            : "—"
                        }
                      />
                    </dl>

                    {entry.cancelReason ? (
                      <p className="mt-3 whitespace-pre-line border-l-2 pl-3 text-sm text-muted-foreground">
                        {entry.cancelReason}
                      </p>
                    ) : null}
                  </div>
                );
              }

              /*
               * Kemajuan dihitung dengan helper yang dipakai gerbang submit final,
               * bukan dengan penyaring sendiri.
               *
               * Hitungan naif "berapa baris section yang `isRequired` dan terisi" akan
               * berselisih dengannya: gerbang itu mengecualikan section turunan (isinya
               * dibaca dari klaim, bukan diketik) dan section yang sudah dicabut —
               * barisnya masih ada di CPAR lama dengan `isRequired` menyala dan isi
               * kosong selamanya. Kartu yang menulis "7 dari 8" sementara tombol
               * submit-nya menerima lembar itu adalah kartu yang berbohong.
               */
              const countable = entry.sections.filter(
                (section) =>
                  section.isRequired &&
                  !isDerivedSection(section.key) &&
                  !isRetiredSection(section.key),
              );
              const missing = missingRequiredSections(entry.sections).length;
              const filled = countable.length - missing;
              const cftCodes = entry.cftMembers.map((member) => member.department.code);

              return (
                <div key={entry.id} className="rounded-md border p-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    {canOpenCpar ? (
                      <Link
                        href={`/cpar/${entry.id}`}
                        className="font-medium tabular text-nid-orange-700 underline-offset-4 hover:underline"
                      >
                        {entry.cparNo}
                      </Link>
                    ) : (
                      <span className="font-medium tabular">{entry.cparNo}</span>
                    )}

                    <CparStageBadge status={entry.status} />

                    {/*
                      Tenggat hanya diperingatkan selama masih menjadi tenggat. CPAR yang
                      sudah dikirim tidak lagi menunggu siapa pun untuk mengisinya, jadi
                      menandainya merah hanya membuat lembar yang sudah selesai terbaca
                      seperti pekerjaan yang terlambat.
                    */}
                    <DueChip
                      dueDate={entry.dueDate}
                      now={new Date()}
                      settled={entry.submittedAt !== null}
                    />

                    <span className="text-xs text-muted-foreground">Siklus {entry.cycle}</span>
                  </div>

                  <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                    <Row
                      label={
                        entry.responsibilityType === "CFT"
                          ? "Main responsible department"
                          : "Departemen penanggung jawab"
                      }
                      value={`${entry.responsibleDept.code} — ${entry.responsibleDept.name}`}
                    />
                    <Row
                      label="Jenis penanganan"
                      value={
                        entry.responsibilityType === "CFT"
                          ? `Cross Functional Team${cftCodes.length > 0 ? ` · ${cftCodes.join(", ")}` : ""}`
                          : "User Department"
                      }
                    />
                    <Row
                      label="Verifier User Dept. Head"
                      value={
                        entry.userHeadVerifier
                          ? `${entry.userHeadVerifier.name}${entry.userHeadVerifier.jobTitle ? ` — ${entry.userHeadVerifier.jobTitle}` : ""}`
                          : "Belum ditunjuk"
                      }
                    />
                    <Row
                      label="Kemajuan pengisian"
                      value={`${filled} dari ${countable.length} section wajib`}
                    />
                    <Row label="Diterbitkan" value={formatDate(entry.issuedAt)} />
                    <Row label="Tenggat pengisian" value={formatDate(entry.dueDate)} />
                    <Row
                      label="Dikirim ke verifikasi"
                      value={entry.submittedAt ? formatDateTime(entry.submittedAt) : "Belum"}
                    />
                    <Row
                      label="Disetujui seluruh verifier"
                      value={entry.approvedAt ? formatDateTime(entry.approvedAt) : "Belum"}
                    />
                    {entry.closedAt ? (
                      <Row label="Pemantauan selesai" value={formatDateTime(entry.closedAt)} />
                    ) : null}
                  </dl>

                  {canOpenCpar ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/cpar/${entry.id}`}>
                          <ClipboardList aria-hidden />
                          Buka CPAR
                        </Link>
                      </Button>

                      {/*
                        Tautan pemantauan baru muncul setelah ada yang dipantau. Sebelum
                        CPAR disetujui, halamannya hanya akan menjelaskan bahwa belum ada
                        apa-apa di sana — tautan yang selalu mengecewakan lebih buruk
                        daripada tautan yang belum ada.
                      */}
                      {entry.status === "MONITORING" || entry.status === "CLOSED" ? (
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/monitoring/${entry.id}`}>
                            <ClipboardCheck aria-hidden />
                            Buka pemantauan
                          </Link>
                        </Button>
                      ) : null}

                      {/*
                        Izinnya dinilai per CPAR, bukan sekali untuk seluruh klaim: wewenang
                        pembatalan menyempit seiring tahap, dan dua CPAR pada klaim yang sama
                        dapat berada di tahap berbeda. Satu panggilan `can` di luar perulangan
                        akan memakai tahap CPAR yang salah untuk CPAR yang lain.
                      */}
                      {can(user, "cpar.cancel", { ...context, gateStatus: claimStatusFor([entry.status]) ?? context.status }) ? (
                        <CancelCpar
                          cparId={entry.id}
                          cparNo={entry.cparNo}
                          consequence={cancelConsequence(entry.status)}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {claim.status === "IGNORED" && claim.ignorationReason ? (
        <Card>
          <CardHeader>
            <CardTitle>Alasan penutupan</CardTitle>
            <CardDescription>
              Klaim ditutup tanpa CPAR oleh {claim.ignoredBy?.name ?? "QA"} pada{" "}
              {formatDateTime(claim.ignoredAt)}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="whitespace-pre-line text-sm">{claim.ignorationReason}</p>

            {ignorationEvidence.length > 0 ? (
              <ul className="space-y-1.5 text-sm">
                {ignorationEvidence.map((file) => (
                  <li key={file.id}>
                    <a
                      href={`/api/files/${file.path}`}
                      target="_blank"
                      rel="noopener"
                      className="text-nid-orange-700 hover:underline"
                    >
                      {file.originalName}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Documents</CardTitle>
          <CardDescription>
            Bad News Information Form dan Quick Information for Abnormal Part, dicetak portal dari
            data klaim ini.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ClaimDocuments documents={documents} pdf={pdfAvailability()} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Activity</CardTitle>
          <CardDescription>Seluruh perpindahan status, diambil dari audit trail.</CardDescription>
        </CardHeader>
        <CardContent>
          <ClaimTimeline entries={entries} />
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Tab CPAR dan Monitoring menyusul pada Fase 4 sampai 6.
      </p>
    </div>
  );
}

/**
 * Kalimat yang muncul di dialog pembatalan, per tahap CPAR.
 *
 * Dialognya menyebut apa yang ikut hilang, bukan bertanya "yakin?". Yang hilang memang
 * berbeda jenis, bukan berbeda derajat: CPAR yang belum disentuh hanya kehilangan
 * penetapannya, sedangkan yang sedang diisi membawa isian dan evidence orang lain.
 *
 * Tahap sejak `UNDER_VERIFICATION` tidak punya kalimat di sini karena matriks izin tidak
 * mengizinkan pembatalannya sama sekali — tombolnya tidak pernah dirender.
 */
function cancelConsequence(status: CparStatus): string {
  if (status === "ISSUED") {
    return (
      "Belum ada yang mengisi CPAR ini. Yang hilang hanya penetapan penanggung jawab dan " +
      "daftar dokumen yang diminta."
    );
  }

  return (
    "Isian section yang sudah masuk beserta evidence-nya ikut dibatalkan, termasuk lembar " +
    "CPAR berwatermark DRAFT yang sudah tercetak. Pekerjaan departemen penanggung jawab " +
    "tidak dapat dikembalikan dari layar ini."
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-sm">{value || "—"}</dd>
    </div>
  );
}

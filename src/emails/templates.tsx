import { render } from "@react-email/render";

import type { NotificationType } from "@/generated/prisma/enums";
import {
  ActionButton,
  AttachmentNote,
  EmailShell,
  Note,
  Paragraph,
  SummaryTable,
  withOutlookGhostTable,
} from "@/emails/primitives";
import type { ClaimEmailPayload, RenderedEmail } from "@/emails/types";

/**
 * Template email (§8).
 *
 * Fase 3 mencakup tiga jenis pertama — yang dipicu Modul 1. Sebelas sisanya ditambahkan
 * bersama modulnya masing-masing; `renderClaimEmail` melempar galat untuk jenis yang
 * belum punya template, supaya tidak ada notifikasi yang diam-diam terkirim kosong.
 */

function summaryRows(payload: ClaimEmailPayload) {
  return [
    ["Claim No.", payload.claimNo],
    ["Type of claim", payload.claimType],
    ["Part", `${payload.partName} · ${payload.internalPartNo}`],
    ["Customer part no.", payload.customerPartNo],
    ["Customer", payload.customerName],
    ["Non-conformance detail", payload.ncDetail],
    ["Product category", payload.productCategory],
    ["Date of occurrence", payload.dateOfOccurrence],
    ["Date of received", payload.dateOfReceived],
    ["Quality problem", payload.qualityProblem],
  ] as const;
}

function ClaimReviewRequest({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.claimNo} menunggu review Anda`}
      heading="Claim information menunggu review Anda"
    >
      <Paragraph>
        {payload.actorName} ({payload.actorJobTitle}) mengirim informasi klaim pelanggan dan
        memerlukan keputusan Anda: setujui untuk diterbitkan, atau kembalikan untuk diperbaiki.
      </Paragraph>

      <SummaryTable rows={summaryRows(payload)} />

      <ActionButton href={`${payload.portalUrl}/review`} label="Open in portal" />
      <AttachmentNote names={payload.attachmentNames ?? []} />
    </EmailShell>
  );
}

function ClaimRevisionRequest({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.claimNo} dikembalikan untuk diperbaiki`}
      heading="Claim information dikembalikan untuk diperbaiki"
    >
      <Paragraph>
        {payload.actorName} ({payload.actorJobTitle}) meminta perbaikan sebelum klaim ini
        diterbitkan. Nomor klaim tetap sama setelah Anda mengirimnya kembali.
      </Paragraph>

      {payload.comment ? <Note>{payload.comment}</Note> : null}

      <SummaryTable rows={summaryRows(payload)} />

      <ActionButton href={`${payload.portalUrl}/edit`} label="Open in portal" />
    </EmailShell>
  );
}

function NewCustomerClaim({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`Klaim baru ${payload.claimNo} — ${payload.partName}`}
      heading="Klaim pelanggan baru diterbitkan"
    >
      <Paragraph>
        Klaim berikut telah disetujui {payload.actorName} ({payload.actorJobTitle}) dan berlaku
        untuk seluruh pihak terkait. Bad News Information Form dan Quick Information for Abnormal
        Part terlampir.
      </Paragraph>

      <SummaryTable rows={summaryRows(payload)} />

      <ActionButton href={payload.portalUrl} label="Open in portal" />
      <AttachmentNote names={payload.attachmentNames ?? []} />
    </EmailShell>
  );
}

function CparRequest({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.cparNo ?? payload.claimNo} — countermeasure diminta untuk ${payload.partName}`}
      heading="Problem Countermeasure Request"
    >
      <Paragraph>
        Departemen Anda ditetapkan sebagai penanggung jawab penanganan klaim berikut oleh{" "}
        {payload.actorName} ({payload.actorJobTitle}). Mohon isi CPAR melalui portal sebelum
        tenggat di bawah.
      </Paragraph>

      <SummaryTable
        rows={[
          ["CPAR No.", payload.cparNo ?? null],
          ["Claim No.", payload.claimNo],
          ["Penanggung jawab", payload.responsibleDept ?? null],
          ["Anggota CFT", payload.cftMembers?.length ? payload.cftMembers.join(", ") : null],
          ["Tenggat pengisian", payload.dueDate ?? null],
          ["Part", `${payload.partName} · ${payload.internalPartNo}`],
          ["Non-conformance detail", payload.ncDetail],
          ["Quality problem", payload.qualityProblem],
        ]}
      />

      {payload.initialDocuments?.length ? (
        <>
          <Paragraph>Dokumen yang diminta dilampirkan bersama CPAR:</Paragraph>
          <ul style={{ margin: "0 0 18px", paddingLeft: "20px", fontSize: "13px", lineHeight: 1.7 }}>
            {payload.initialDocuments.map((document) => (
              <li key={document}>{document}</li>
            ))}
          </ul>
        </>
      ) : null}

      {payload.comment ? <Note>{payload.comment}</Note> : null}

      <ActionButton href={`${payload.portalUrl}`} label="Open in portal" />
      <AttachmentNote names={payload.attachmentNames ?? []} />
    </EmailShell>
  );
}

function ClaimIgnoration({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.claimNo} ditutup tanpa CPAR`}
      heading="Klaim ditutup tanpa countermeasure"
    >
      <Paragraph>
        {payload.actorName} ({payload.actorJobTitle}) menutup klaim berikut sebagai{" "}
        <strong>Ignored</strong>. Tidak ada CPAR yang diterbitkan; alasan dan evidence-nya
        tercatat di portal.
      </Paragraph>

      {payload.comment ? <Note>{payload.comment}</Note> : null}

      <SummaryTable rows={summaryRows(payload)} />

      <ActionButton href={payload.portalUrl} label="Open in portal" />
      <AttachmentNote names={payload.attachmentNames ?? []} />
    </EmailShell>
  );
}

function cparRows(payload: ClaimEmailPayload) {
  return [
    ["CPAR No.", payload.cparNo ?? null],
    ["Claim No.", payload.claimNo],
    ["Siklus", payload.cycle ? `#${payload.cycle}` : null],
    ["Penanggung jawab", payload.responsibleDept ?? null],
    ["Part", `${payload.partName} · ${payload.internalPartNo}`],
    ["Non-conformance detail", payload.ncDetail],
    ["Quality problem", payload.qualityProblem],
  ] as const;
}

/** Daftar bernomor; dipakai untuk kapasitas verifier dan section yang ditandai. */
function BulletList({ items }: { items: readonly string[] }) {
  return (
    <ul style={{ margin: "0 0 18px", paddingLeft: "20px", fontSize: "13px", lineHeight: 1.7 }}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function CparReviewRequest({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.cparNo ?? payload.claimNo} menunggu verifikasi Anda`}
      heading="CPAR menunggu verifikasi Anda"
    >
      <Paragraph>
        {payload.actorName} ({payload.actorJobTitle}) mengirim CPAR berikut untuk diverifikasi.
        Setujui bila countermeasure-nya memadai, atau kembalikan dengan catatan perbaikan —
        CPAR baru disetujui setelah seluruh kapasitas di bawah menyatakan Verified.
      </Paragraph>

      <SummaryTable rows={cparRows(payload)} />

      {payload.verifierCapacities?.length ? (
        <>
          <Paragraph>Kapasitas yang harus memutuskan pada siklus ini:</Paragraph>
          <BulletList items={payload.verifierCapacities} />
        </>
      ) : null}

      <ActionButton href={payload.cparUrl ?? payload.portalUrl} label="Open in portal" />
      <AttachmentNote names={payload.attachmentNames ?? []} />
    </EmailShell>
  );
}

function CparRevisionRequest({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.cparNo ?? payload.claimNo} dikembalikan untuk diperbaiki`}
      heading="CPAR dikembalikan untuk diperbaiki"
    >
      <Paragraph>
        {payload.actorName} ({payload.actorJobTitle}) meminta perbaikan pada CPAR berikut.
        Seluruh section dibuka kembali dan siklus naik; verifikasi diulang dari awal setelah
        Anda mengirimnya kembali.
      </Paragraph>

      {payload.comment ? <Note>{payload.comment}</Note> : null}

      {payload.targetSections?.length ? (
        <>
          <Paragraph>Section yang ditandai perlu diperbaiki:</Paragraph>
          <BulletList items={payload.targetSections} />
        </>
      ) : null}

      <SummaryTable rows={cparRows(payload)} />

      <ActionButton href={payload.cparUrl ?? payload.portalUrl} label="Open in portal" />
    </EmailShell>
  );
}

function CparApproved({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.cparNo ?? payload.claimNo} disetujui`}
      heading="CPAR disetujui seluruh verifier"
    >
      <Paragraph>
        CPAR berikut telah disetujui seluruh kapasitas verifier. Countermeasure-nya berlaku,
        dan tahap berikutnya adalah pemantauan efektivitas (CAPA monitoring).
      </Paragraph>

      <SummaryTable rows={cparRows(payload)} />

      {payload.verifierCapacities?.length ? (
        <>
          <Paragraph>Disetujui oleh:</Paragraph>
          <BulletList items={payload.verifierCapacities} />
        </>
      ) : null}

      <ActionButton href={payload.cparUrl ?? payload.portalUrl} label="Open in portal" />
      <AttachmentNote names={payload.attachmentNames ?? []} />
    </EmailShell>
  );
}

function MonitoringEvidenceRequest({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`Pemantauan CAPA dimulai untuk ${payload.cparNo ?? payload.claimNo}`}
      heading="Pemantauan efektivitas CAPA dimulai"
    >
      <Paragraph>
        {payload.actorName} ({payload.actorJobTitle}) membuka jadwal pemantauan untuk
        countermeasure berikut. Mohon kumpulkan evidence tiap periode melalui portal sebelum
        tenggatnya; QA bersama manajemen yang akan menilai efektivitasnya.
      </Paragraph>

      <SummaryTable rows={cparRows(payload)} />

      {payload.periods?.length ? (
        <>
          <Paragraph>Jadwal periode:</Paragraph>
          <BulletList items={payload.periods} />
        </>
      ) : null}

      <ActionButton href={payload.cparUrl ?? payload.portalUrl} label="Open in portal" />
    </EmailShell>
  );
}

function CparEvidenceRequest({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`Anda diminta melengkapi ${payload.cparNo ?? payload.claimNo}`}
      heading="Permintaan evidence"
    >
      <Paragraph>
        {payload.picName ? `${payload.picName}, ` : ""}
        {payload.actorName} ({payload.actorJobTitle}) meminta Anda melengkapi bagian berikut pada
        CPAR di bawah ini. Unggah berkasnya melalui portal; selama belum terlampir, bagian ini
        terbaca belum terpenuhi dan menahan pengiriman CPAR.
      </Paragraph>

      {payload.requestedItems?.length ? <BulletList items={payload.requestedItems} /> : null}

      <SummaryTable rows={cparRows(payload)} />

      {payload.dueDate ? <Note>Tenggat: {payload.dueDate}</Note> : null}

      <ActionButton href={payload.cparUrl ?? payload.portalUrl} label="Open in portal" />
    </EmailShell>
  );
}

function CparDailyReminder({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.cparNo ?? payload.claimNo} lewat tenggat dan belum dikirim`}
      heading="CPAR lewat tenggat"
    >
      <Paragraph>
        CPAR di bawah ini sudah melewati tanggal jatuh temponya dan belum dikirim ke rantai
        verifikasi. Mohon lengkapi section yang masih kosong, lalu tekan Submit final report pada
        portal.
      </Paragraph>

      <SummaryTable rows={cparRows(payload)} />

      {payload.dueDate ? <Note>Tenggat pengisian: {payload.dueDate}</Note> : null}

      <ActionButton href={payload.cparUrl ?? payload.portalUrl} label="Open in portal" />
    </EmailShell>
  );
}

function CparReviewReminder({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.cparNo ?? payload.claimNo} menunggu keputusan verifikasi Anda`}
      heading="CPAR menunggu keputusan Anda"
    >
      <Paragraph>
        CPAR di bawah ini sudah dikirim dan masih menunggu keputusan. Selama belum seluruh
        kapasitas memutuskan, klaimnya tidak dapat maju ke pemantauan CAPA.
      </Paragraph>

      {payload.verifierCapacities?.length ? (
        <>
          <Paragraph>Kapasitas yang belum memutuskan:</Paragraph>
          <BulletList items={payload.verifierCapacities} />
        </>
      ) : null}

      <SummaryTable rows={cparRows(payload)} />

      <ActionButton href={payload.cparUrl ?? payload.portalUrl} label="Open in portal" />
    </EmailShell>
  );
}

function MonitoringWeeklyReminder({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`Periode ${payload.periodNo ?? ""} jatuh tempo besok`}
      heading="Periode pemantauan jatuh tempo besok"
    >
      <Paragraph>
        Periode {payload.periodNo ?? "pemantauan"} pada klaim di bawah ini jatuh tempo besok dan
        belum dinilai. Mohon lengkapi evidence periode ini melalui portal supaya penilaiannya
        dapat dilakukan tepat waktu.
      </Paragraph>

      <SummaryTable rows={cparRows(payload)} />

      {payload.dueDate ? <Note>Jatuh tempo: {payload.dueDate}</Note> : null}

      <ActionButton href={payload.cparUrl ?? payload.portalUrl} label="Open in portal" />
    </EmailShell>
  );
}

function CapaNotEffective({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`CAPA ${payload.cparNo ?? payload.claimNo} dinyatakan tidak efektif`}
      heading="CAPA dinyatakan tidak efektif"
    >
      <Paragraph>
        {payload.actorName} ({payload.actorJobTitle}) menilai periode{" "}
        {payload.periodNo ?? "pemantauan"} sebagai <strong>Not Effective</strong>. Countermeasure
        dibuka kembali: seluruh section CPAR dapat diisi lagi, dan verifikasi diulang dari awal
        pada siklus baru.
      </Paragraph>

      {payload.comment ? <Note>{payload.comment}</Note> : null}

      <SummaryTable rows={cparRows(payload)} />

      <ActionButton href={payload.cparUrl ?? payload.portalUrl} label="Open in portal" />
    </EmailShell>
  );
}

function MonitoringFinished({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.claimNo} ditutup — Verified Closed`}
      heading="Klaim ditutup — Verified Closed"
    >
      <Paragraph>
        Seluruh periode pemantauan dinyatakan efektif dan Improvement Report sudah tersimpan.
        Klaim berikut ditutup oleh {payload.actorName} ({payload.actorJobTitle}).
      </Paragraph>

      {payload.comment ? <Note>{payload.comment}</Note> : null}

      <SummaryTable rows={cparRows(payload)} />

      {payload.periods?.length ? (
        <>
          <Paragraph>Hasil pemantauan:</Paragraph>
          <BulletList items={payload.periods} />
        </>
      ) : null}

      <ActionButton href={payload.cparUrl ?? payload.portalUrl} label="Open in portal" />
      <AttachmentNote names={payload.attachmentNames ?? []} />
    </EmailShell>
  );
}

function CparCancelled({ payload }: { payload: ClaimEmailPayload }) {
  return (
    <EmailShell
      preview={`${payload.cparNo ?? payload.claimNo} dibatalkan`}
      heading="CPAR dibatalkan"
    >
      <Paragraph>
        {payload.actorName} ({payload.actorJobTitle}) membatalkan CPAR berikut.{" "}
        <strong>Pengisiannya dihentikan</strong> dan tidak perlu dilanjutkan.
      </Paragraph>

      <SummaryTable
        rows={[
          ["CPAR No.", payload.cparNo ?? null],
          ["Claim No.", payload.claimNo],
          ["Penanggung jawab", payload.responsibleDept ?? null],
          ["Part", `${payload.partName} · ${payload.internalPartNo}`],
          ["Non-conformance detail", payload.ncDetail],
        ]}
      />

      {/*
        Alasan dikirim sebagai Note, bukan baris tabel. Ia wajib diisi dan ia satu-satunya
        hal yang menjelaskan kenapa pekerjaan yang sudah berjalan dihentikan — orang yang
        membacanya perlu menemukannya tanpa mencari.
      */}
      {payload.comment ? <Note>{payload.comment}</Note> : null}

      <Paragraph>
        Nomor CPAR di atas tidak dipakai ulang. Bila penanganan tetap dibutuhkan, CPAR baru
        akan diterbitkan dengan nomor berikutnya.
      </Paragraph>

      <ActionButton href={payload.portalUrl} label="Open in portal" />
    </EmailShell>
  );
}

const SUBJECTS: Partial<Record<NotificationType, (payload: ClaimEmailPayload) => string>> = {
  CLAIM_REVIEW_REQUEST: (p) => `[NCC] Review request — ${p.claimNo} (${p.partName})`,
  CLAIM_REVISION_REQUEST: (p) => `[NCC] Revisi diminta — ${p.claimNo} (${p.partName})`,
  NEW_CUSTOMER_CLAIM: (p) => `[NCC] Klaim pelanggan baru — ${p.claimNo} (${p.partName})`,
  CPAR_REQUEST: (p) => `[NCC] CPAR request — ${p.cparNo ?? p.claimNo} (${p.partName})`,
  CPAR_CANCELLED: (p) => `[NCC] CPAR dibatalkan — ${p.cparNo ?? p.claimNo} (${p.partName})`,
  CLAIM_IGNORATION: (p) => `[NCC] Klaim ditutup tanpa CPAR — ${p.claimNo} (${p.partName})`,
  CPAR_REVIEW_REQUEST: (p) =>
    `[NCC] Verifikasi CPAR — ${p.cparNo ?? p.claimNo} siklus ${p.cycle ?? 1} (${p.partName})`,
  CPAR_REVISION_REQUEST: (p) =>
    `[NCC] CPAR perlu perbaikan — ${p.cparNo ?? p.claimNo} (${p.partName})`,
  CPAR_APPROVED: (p) => `[NCC] CPAR disetujui — ${p.cparNo ?? p.claimNo} (${p.partName})`,
  CPAR_EVIDENCE_REQUEST: (p) =>
    `[NCC] Permintaan evidence — ${p.cparNo ?? p.claimNo} (${p.partName})`,
  CPAR_DAILY_REMINDER: (p) =>
    `[NCC] Pengingat: CPAR lewat tenggat — ${p.cparNo ?? p.claimNo} (${p.partName})`,
  CPAR_REVIEW_REMINDER: (p) =>
    `[NCC] Pengingat: CPAR menunggu keputusan — ${p.cparNo ?? p.claimNo} (${p.partName})`,
  MONITORING_WEEKLY_REMINDER: (p) =>
    `[NCC] Pengingat: periode ${p.periodNo ?? "?"} jatuh tempo besok — ${p.cparNo ?? p.claimNo} (${p.partName})`,
  MONITORING_EVIDENCE_REQUEST: (p) =>
    `[NCC] Pemantauan CAPA dimulai — ${p.cparNo ?? p.claimNo} (${p.partName})`,
  CAPA_NOT_EFFECTIVE: (p) =>
    `[NCC] CAPA tidak efektif — ${p.cparNo ?? p.claimNo} periode ${p.periodNo ?? "?"} (${p.partName})`,
  MONITORING_FINISHED: (p) => `[NCC] Verified Closed — ${p.claimNo} (${p.partName})`,
};

const TEMPLATES: Partial<
  Record<NotificationType, (props: { payload: ClaimEmailPayload }) => React.ReactElement>
> = {
  CLAIM_REVIEW_REQUEST: ClaimReviewRequest,
  CLAIM_REVISION_REQUEST: ClaimRevisionRequest,
  NEW_CUSTOMER_CLAIM: NewCustomerClaim,
  CPAR_REQUEST: CparRequest,
  CPAR_CANCELLED: CparCancelled,
  CLAIM_IGNORATION: ClaimIgnoration,
  CPAR_REVIEW_REQUEST: CparReviewRequest,
  CPAR_REVISION_REQUEST: CparRevisionRequest,
  CPAR_APPROVED: CparApproved,
  CPAR_EVIDENCE_REQUEST: CparEvidenceRequest,
  CPAR_DAILY_REMINDER: CparDailyReminder,
  CPAR_REVIEW_REMINDER: CparReviewReminder,
  MONITORING_WEEKLY_REMINDER: MonitoringWeeklyReminder,
  MONITORING_EVIDENCE_REQUEST: MonitoringEvidenceRequest,
  CAPA_NOT_EFFECTIVE: CapaNotEffective,
  MONITORING_FINISHED: MonitoringFinished,
};

export function hasTemplate(type: NotificationType): boolean {
  return TEMPLATES[type] !== undefined;
}

export function renderSubject(type: NotificationType, payload: ClaimEmailPayload): string {
  const build = SUBJECTS[type];
  if (!build) throw new Error(`Subject email untuk ${type} belum dibuat.`);

  return build(payload);
}

export async function renderClaimEmail(
  type: NotificationType,
  payload: ClaimEmailPayload,
): Promise<RenderedEmail> {
  const Template = TEMPLATES[type];

  if (!Template) {
    throw new Error(
      `Template email untuk ${type} belum dibuat. Tambahkan di src/emails/templates.tsx sebelum mengantrekannya.`,
    );
  }

  const element = <Template payload={payload} />;

  // Versi teks selalu ikut dikirim: beberapa klien email korporat memblokir HTML,
  // dan pemindai keamanan membaca bagian teksnya.
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);

  // Komentar kondisional dipasang sesudah render karena React tidak dapat menghasilkan
  // simpul komentar; versi teks tidak menyentuhnya sama sekali.
  return { subject: renderSubject(type, payload), html: withOutlookGhostTable(html), text };
}

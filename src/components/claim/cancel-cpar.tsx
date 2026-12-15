"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, Loader2, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CANCEL_REASON_MIN } from "@/schemas/cpar";
import { cancelCpar } from "@/server/actions/cpar";

/**
 * Membatalkan satu CPAR, dengan alasan yang wajib diisi.
 *
 * Dialognya menyebut apa yang ikut hilang, bukan sekadar bertanya "yakin?". Yang hilang
 * berbeda per tahap — CPAR yang belum disentuh hanya kehilangan penetapannya, sedangkan
 * yang sedang diisi membawa isian orang lain — dan kalimat itu dikirim dari server lewat
 * `consequence`, karena server yang tahu tahapnya.
 *
 * Tombolnya hanya dirender bila `can(user, "cpar.cancel", context)` lolos di server;
 * komponen ini tidak memutuskan apa pun tentang izin.
 */
export function CancelCpar({
  cparId,
  cparNo,
  consequence,
}: {
  cparId: string;
  cparNo: string;
  consequence: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();

  const remaining = Math.max(0, CANCEL_REASON_MIN - reason.trim().length);

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="text-destructive hover:bg-[var(--status-danger-bg)] hover:text-destructive"
        onClick={() => setOpen(true)}
        disabled={isPending}
      >
        {isPending ? <Loader2 aria-hidden className="animate-spin" /> : <Ban aria-hidden />}
        Batalkan CPAR
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (isPending) return;
          setOpen(next);
          if (!next) setErrors([]);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TriangleAlert aria-hidden className="size-5 text-destructive" />
              Batalkan {cparNo}?
            </DialogTitle>
            <DialogDescription>{consequence}</DialogDescription>
          </DialogHeader>

          <p className="text-sm text-muted-foreground">
            Nomor <span className="tabular">{cparNo}</span> tidak akan dipakai ulang. CPAR ini
            tetap tampil di halaman klaim beserta alasan di bawah, supaya lubang pada urutan
            nomor punya penjelasan.
          </p>

          <div className="grid gap-2">
            <Label htmlFor="cancel-reason">Alasan pembatalan</Label>
            <Textarea
              id="cancel-reason"
              rows={4}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              aria-describedby="cancel-reason-counter"
              placeholder="Mis. CPAR salah alamat: akar masalahnya pada proses di Warehouse, bukan Production."
            />
            <p id="cancel-reason-counter" className="text-xs text-muted-foreground">
              {remaining > 0
                ? `Kurang ${remaining} karakter lagi.`
                : `${reason.trim().length} karakter.`}
            </p>
            {errors.length > 0 ? (
              <p className="text-xs text-destructive">{errors.join(" ")}</p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Jangan batalkan
            </Button>

            <Button
              type="button"
              variant="destructive"
              disabled={isPending || remaining > 0}
              onClick={() =>
                startTransition(async () => {
                  const result = await cancelCpar(cparId, { reason });

                  if (!result.ok) {
                    setErrors(result.fieldErrors?.reason ?? []);
                    toast.error("CPAR gagal dibatalkan", { description: result.message });
                    return;
                  }

                  toast.success(result.message ?? `${cparNo} dibatalkan`);
                  setOpen(false);
                  setReason("");
                  setErrors([]);
                  router.refresh();
                })
              }
            >
              {isPending ? <Loader2 aria-hidden className="animate-spin" /> : <Ban aria-hidden />}
              Ya, batalkan CPAR
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

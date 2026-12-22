"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/i18n/client";
import type { CancelReason } from "@/generated/prisma/enums";

const REASONS: CancelReason[] = ["PRICE", "CHANGED_MIND", "WRONG_NUMBER", "DUPLICATE", "FAKE", "OTHER"];

/** One tap on the reason cancels the order (keys 1 to 6). */
export function CancelDialog({
  open,
  onOpenChange,
  pending,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onPick: (reason: CancelReason) => void;
}) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-sm"
        onKeyDown={(e) => {
          const reason = e.repeat || e.ctrlKey || e.metaKey || e.altKey ? undefined : REASONS[Number(e.key) - 1];
          if (reason && !pending) onPick(reason);
        }}
      >
        <DialogHeader>
          <DialogTitle>{t.confirm.cancelTitle}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-2">
          {REASONS.map((r, i) => (
            <Button key={r} variant="outline" className="h-11 justify-between" disabled={pending} onClick={() => onPick(r)}>
              {t.cancelReason[r]}
              <kbd className="hidden rounded border border-current/30 px-1 text-[10px] opacity-70 lg:inline">{i + 1}</kbd>
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** "2026-11-06T14:30" in the browser's local time. */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CallbackDialog({
  open,
  onOpenChange,
  pending,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onPick: (date: Date) => void;
}) {
  const { t } = useI18n();
  const [custom, setCustom] = useState("");
  const [error, setError] = useState(false);

  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);
  const tomorrow10 = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
    return d;
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setError(false);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t.confirm.callbackTitle}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-2">
          <Button variant="outline" className="h-11 justify-start" disabled={pending} onClick={() => onPick(inHours(1))}>
            {t.confirm.callbackIn1h}
          </Button>
          <Button variant="outline" className="h-11 justify-start" disabled={pending} onClick={() => onPick(inHours(3))}>
            {t.confirm.callbackIn3h}
          </Button>
          <Button variant="outline" className="h-11 justify-start" disabled={pending} onClick={() => onPick(tomorrow10())}>
            {t.confirm.callbackTomorrow}
          </Button>
        </div>
        <form
          className="space-y-2 border-t pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            const d = new Date(custom);
            if (!custom || isNaN(d.getTime()) || d.getTime() <= Date.now()) {
              setError(true);
              return;
            }
            onPick(d);
          }}
        >
          <label htmlFor="callback-at" className="text-sm font-medium">
            {t.confirm.callbackCustom}
          </label>
          <Input
            id="callback-at"
            type="datetime-local"
            dir="ltr"
            value={custom}
            min={toLocalInput(new Date())}
            onChange={(e) => {
              setCustom(e.target.value);
              setError(false);
            }}
            aria-invalid={error}
          />
          {error && <p className="text-sm text-destructive">{t.confirm.callbackInvalid}</p>}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              {t.confirm.callbackSave}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

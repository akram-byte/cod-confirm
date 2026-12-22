"use client";

import { useState, useTransition } from "react";
import { Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { chooseDesk, loadDesks, saveTracking } from "../delivery/actions";

/** Saves on blur or Enter, only when the value changed. */
export function TrackingField({ id, value }: { id: string; value: string }) {
  const { t } = useI18n();
  const [text, setText] = useState(value);
  const [saved, setSaved] = useState(value);
  const [pending, startTransition] = useTransition();

  function save() {
    const next = text.trim();
    if (next === saved) return;
    startTransition(async () => {
      const res = await saveTracking(id, next).catch(() => ({ ok: false }));
      if (res.ok) {
        setSaved(next);
        toast.success(t.delivery.trackingSaved);
      } else {
        setText(saved);
        toast.error(t.common.error);
      }
    });
  }

  return (
    <div className="relative w-48">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        placeholder={t.delivery.trackingPlaceholder}
        aria-label={t.delivery.tracking}
        maxLength={60}
        dir="ltr"
        className="h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 rtl:text-right"
      />
      {pending && <Loader2 className="absolute top-1/2 end-2 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />}
    </div>
  );
}

/** Courier office for a stop-desk order: the list loads from the courier on first click. */
export function DeskPicker({ id, wilayaCode, current }: { id: string; wilayaCode: number; current: string }) {
  const { t } = useI18n();
  const [desks, setDesks] = useState<{ id: string; name: string; address: string }[] | null>(null);
  const [name, setName] = useState(current);
  const [pending, startTransition] = useTransition();

  function open() {
    startTransition(async () => {
      const res = await loadDesks(wilayaCode).catch(() => ({ ok: false as const, desks: [] }));
      if (!res.ok) toast.error(t.common.error);
      else if (res.desks.length === 0) toast.error(t.courier.noDesks);
      else setDesks(res.desks);
    });
  }

  function pick(deskId: string) {
    const desk = desks?.find((d) => d.id === deskId);
    if (!desk) return;
    startTransition(async () => {
      const res = await chooseDesk(id, deskId).catch(() => ({ ok: false }));
      if (!res.ok) {
        toast.error(t.common.error);
        return;
      }
      setName(desk.name);
      setDesks(null);
      toast.success(t.courier.deskSaved);
    });
  }

  if (desks) {
    return (
      <select
        autoFocus
        defaultValue=""
        disabled={pending}
        onChange={(e) => pick(e.target.value)}
        aria-label={t.courier.desk}
        className="h-10 w-full max-w-72 rounded-lg border border-input bg-card px-2 text-sm"
      >
        <option value="" disabled>
          {t.courier.chooseDesk}
        </option>
        {desks.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name} — {d.address}
          </option>
        ))}
      </select>
    );
  }

  return (
    <button
      type="button"
      onClick={open}
      disabled={pending}
      className={cn(
        "inline-flex min-h-10 max-w-72 items-center gap-1.5 truncate rounded-lg px-3 text-sm font-medium",
        name ? "border border-input hover:bg-muted" : "bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]",
      )}
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <MapPin className="size-3.5" />}
      {name || t.courier.chooseDesk}
    </button>
  );
}

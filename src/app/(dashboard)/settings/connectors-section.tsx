"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Field } from "@/components/field";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { ECOTRACK_COMPANIES, courierFields, courierSite, isEcotrackCompany, needsFromWilaya, type CourierId } from "@/lib/courier/fields";
import type { CourierCheck } from "@/lib/courier";
import { checkCourierConnection, connectCourier, disconnectCourier, setMainCourier } from "./courier-actions";
import { CourierPlate } from "./courier-plate";
import { CourierCheckResult } from "./courier-check-result";

export type CourierRow = {
  id: CourierId;
  label: string | null; // name the seller gave (EcoTrack), when connected
  connected: boolean;
  main: boolean; // takes the new parcels
  onRoad: number;
  fields: Record<string, { value?: string; saved?: boolean }>; // secrets: only "saved"
};

const FIRST = 8; // couriers shown before "Show all"

export function ConnectorsSection({ couriers, fromWilaya, wilayas }: { couriers: CourierRow[]; fromWilaya: number; wilayas: { code: number; label: string }[] }) {
  const { t } = useI18n();
  const c = t.connectors;
  const [open, setOpen] = useState<CourierId | null>(null);
  const [leaving, setLeaving] = useState<CourierRow | null>(null);
  const [all, setAll] = useState(false);
  const [pending, startTransition] = useTransition();

  const nameOf = (r: CourierRow) => r.label ?? courierName(r.id, c.names);
  const connected = couriers.filter((r) => r.connected).sort((a, b) => Number(b.main) - Number(a.main));
  const available = couriers.filter((r) => !r.connected);
  const shown = all ? available : available.slice(0, FIRST);
  const current = couriers.find((r) => r.id === open);

  function run(action: () => Promise<{ ok: boolean }>, done: string) {
    startTransition(async () => {
      const res = await action().catch(() => ({ ok: false }));
      if (res.ok) toast.success(done);
      else toast.error(t.common.error);
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[17px] font-semibold">{c.title}</h2>
        <p className="mt-1 max-w-prose text-[15px] text-muted-foreground">{c.description}</p>
      </div>

      {connected.length > 0 && (
        <section>
          <h3 className="mb-2 text-[15px] font-semibold">{c.connectedTitle}</h3>
          <ul className="divide-y rounded-lg border bg-card">
            {connected.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <CourierPlate id={r.id} name={nameOf(r)} className="h-12 w-28 max-sm:hidden" />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="flex items-center gap-2 text-[15px] font-semibold">
                    <CircleCheck className="size-4 shrink-0 text-positive" aria-hidden />
                    <bdi>{nameOf(r)}</bdi>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {r.main ? c.main : c.notMain}
                    {r.onRoad > 0 && <span className="ms-3">{fill(c.onRoad, { count: r.onRoad })}</span>}
                  </p>
                </div>
                <div className="flex gap-2">
                  {!r.main && (
                    <Button variant="outline" className="h-10 md:h-9" disabled={pending} onClick={() => run(() => setMainCourier(r.id), fill(c.nowMain, { courier: nameOf(r) }))}>
                      {c.use}
                    </Button>
                  )}
                  <Button variant="outline" className="h-10 md:h-9" onClick={() => setOpen(r.id)}>
                    {c.manage}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="mb-2 text-[15px] font-semibold">{connected.length > 0 ? c.otherTitle : c.pickTitle}</h3>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((r) => (
            <li key={r.id} className="flex flex-col rounded-2xl border bg-card p-3 shadow-(--lift) md:p-3.5">
              <CourierPlate id={r.id} name={nameOf(r)} className="h-[72px] w-full" />
              <div className="my-3 flex-1">
                <p className="text-[15px] leading-5 font-semibold">
                  <bdi>{nameOf(r)}</bdi>
                </p>
                {r.id === "demo" && <p className="mt-0.5 text-[13px] leading-4 text-muted-foreground">{c.hints[r.id]}</p>}
              </div>
              <Button className="h-10 w-full rounded-full" aria-label={fill(c.connectTo, { courier: nameOf(r) })} onClick={() => setOpen(r.id)}>
                {c.connect}
              </Button>
            </li>
          ))}
        </ul>
        {!all && available.length > FIRST && (
          <Button variant="ghost" className="mt-2 h-10 md:h-9" onClick={() => setAll(true)}>
            {fill(c.showAll, { count: available.length })}
          </Button>
        )}
      </section>

      <Dialog open={!!current} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          {current && (
            <CourierForm
              key={current.id}
              row={current}
              name={nameOf(current)}
              fromWilaya={fromWilaya}
              wilayas={wilayas}
              onClose={() => setOpen(null)}
              onDisconnect={() => {
                setOpen(null);
                setLeaving(current);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={leaving !== null} onOpenChange={(o) => !o && setLeaving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{leaving && fill(c.disconnectTitle, { courier: nameOf(leaving) })}</AlertDialogTitle>
            <AlertDialogDescription>
              {leaving && (leaving.onRoad > 0 ? fill(c.disconnectRoad, { count: leaving.onRoad }) : c.disconnectText)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (leaving) run(() => disconnectCourier(leaving.id), fill(c.disconnected, { courier: nameOf(leaving) }));
                setLeaving(null);
              }}
            >
              {c.disconnect}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function courierName(id: CourierId, names: { ecotrack: string; demo: string }) {
  if (isEcotrackCompany(id)) return ECOTRACK_COMPANIES[id].label;
  if (id === "yalidine") return "Yalidine";
  if (id === "zrexpress") return "ZR Express";
  if (id === "noest") return "Noest Express";
  if (id === "guepex") return "Guepex";
  return names[id];
}

/** Keys of one courier. Connecting signs in to the courier first; nothing is saved when it refuses. */
function CourierForm(props: {
  row: CourierRow;
  name: string;
  fromWilaya: number;
  wilayas: { code: number; label: string }[];
  onClose: () => void;
  onDisconnect: () => void;
}) {
  const { row, name } = props;
  const { t } = useI18n();
  const c = t.connectors;
  const [wasConnected] = useState(row.connected);
  const [values, setValues] = useState<Record<string, string>>({});
  const [fromWilaya, setFromWilaya] = useState(props.fromWilaya);
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const [result, setResult] = useState<CourierCheck | null>(null);
  const [connecting, startConnect] = useTransition();
  const [checking, startCheck] = useTransition();
  const busy = connecting || checking;

  const fields = courierFields(row.id);
  const site = courierSite(row.id);
  const needsFrom = needsFromWilaya(row.id);
  const help = isEcotrackCompany(row.id) ? c.help.company : c.help[row.id];

  function connect(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    setError(null);
    startConnect(async () => {
      const res = await connectCourier({ id: row.id, fromWilaya, values }).catch(() => ({ ok: false as const, error: "save" as const }));
      if (res.ok) {
        setValues({});
        setResult(res.result);
        toast.success(fill(c.nowConnected, { courier: name }));
        return;
      }
      const label = "field" in res ? c.fields[res.field as keyof typeof c.fields] : "";
      setError({
        field: "field" in res ? res.field : res.error,
        message:
          res.error === "missing"
            ? fill(c.errMissing, { field: label })
            : res.error === "invalid"
              ? fill(c.errInvalid, { field: label })
              : res.error === "fromWilaya"
                ? c.errFromWilaya
                : res.error === "refused"
                  ? res.message
                  : t.common.error,
      });
    });
  }

  function check() {
    setResult(null);
    setError(null);
    startCheck(async () => {
      const res = await checkCourierConnection(row.id).catch((e) => ({ ok: false as const, message: String(e) }));
      if (res.ok) setResult(res.result);
      else setError({ field: "refused", message: res.message });
    });
  }

  // Just connected: only the answer of the courier, then "Done".
  if (result && !wasConnected) {
    return (
      <>
        <DialogHeader>
          <DialogTitle className="pe-8 text-[17px] font-semibold">{fill(c.nowConnected, { courier: name })}</DialogTitle>
          <DialogDescription>{row.main ? c.main : c.notMain}</DialogDescription>
        </DialogHeader>
        <CourierCheckResult result={result} />
        <Button className="h-10" onClick={props.onClose}>
          {c.done}
        </Button>
      </>
    );
  }

  const formError = error && (error.field === "refused" || error.field === "save") ? error.message : null;
  return (
    <form onSubmit={connect} className="grid gap-4">
      <DialogHeader>
        <DialogTitle className="pe-8 text-[17px] font-semibold">{wasConnected ? name : fill(c.connectTo, { courier: name })}</DialogTitle>
        <DialogDescription>{fill(help, { courier: name })}</DialogDescription>
        {site && (
          <a href={site} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            {fill(c.openSite, { courier: name })}
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </DialogHeader>

      {fields.map((f) => {
        const s = row.fields[f.id] ?? {};
        return (
          <Field key={f.id} id={`courier-${f.id}`} label={c.fields[f.id]} error={error?.field === f.id ? error.message : undefined}>
            <Input
              id={`courier-${f.id}`}
              dir="ltr"
              type={f.secret ? "password" : "text"}
              autoComplete="off"
              placeholder={f.secret ? (s.saved ? c.secretSaved : c.secretPaste) : f.placeholder}
              value={values[f.id] ?? (f.secret ? "" : (s.value ?? ""))}
              onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
              aria-invalid={error?.field === f.id}
              maxLength={500}
              disabled={busy}
            />
          </Field>
        );
      })}

      <Field id="courierFrom" label={needsFrom ? c.fromWilaya : c.fromWilayaOptional} error={error?.field === "fromWilaya" ? error.message : undefined}>
        <NativeSelect
          id="courierFrom"
          className="w-full"
          value={fromWilaya}
          onChange={(e) => setFromWilaya(Number(e.target.value))}
          aria-invalid={error?.field === "fromWilaya"}
          disabled={busy}
        >
          <NativeSelectOption value={0}>{c.fromWilayaPick}</NativeSelectOption>
          {props.wilayas.map((w) => (
            <NativeSelectOption key={w.code} value={w.code}>
              {w.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>

      {formError && (
        <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            {c.failed} <bdi dir="ltr">{formError}</bdi>
          </span>
        </p>
      )}
      {result && <CourierCheckResult result={result} />}
      {busy && (
        <p role="status" className="text-sm text-muted-foreground">
          {fill(c.checkingText, { courier: name })}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-10 flex-1" disabled={busy}>
          {connecting && <Loader2 className="size-4 animate-spin" />}
          {connecting ? c.connecting : wasConnected ? t.common.save : c.connect}
        </Button>
        {wasConnected && (
          <Button type="button" variant="outline" className="h-10 flex-1" disabled={busy} onClick={check}>
            {checking && <Loader2 className="size-4 animate-spin" />}
            {c.check}
          </Button>
        )}
      </div>
      {wasConnected && (
        <Button type="button" variant="ghost" className="h-10 text-destructive" disabled={busy} onClick={props.onDisconnect}>
          {c.disconnect}
        </Button>
      )}
    </form>
  );
}

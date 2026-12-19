"use client";

import { useState, useTransition } from "react";
import { Loader2, Truck, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import {
  COURIER_CHOICES,
  COURIER_FIELDS,
  NEEDS_FROM_WILAYA,
  type CourierChoice,
} from "@/lib/courier/fields";
import { saveCourier } from "./courier-actions";
import { CourierSection } from "./courier-section";

/** What the form may know about saved keys: plain values, and only "saved" for secrets. */
export type FieldState = Record<string, { value?: string; saved?: boolean }>;

export function CourierPicker(props: {
  current: CourierChoice;
  fromEnv: boolean;
  fromWilaya: number;
  wilayas: { code: number; label: string }[];
  fields: Record<string, FieldState>;
  onRoad: Record<string, number>; // parcels still on the road, per courier name
  activeLabel: string | null;
}) {
  const { t } = useI18n();
  const c = t.courierSettings;
  const [saved, setSaved] = useState({
    choice: props.current,
    label: props.activeLabel,
    fromEnv: props.fromEnv,
  });
  const [choice, setChoice] = useState<CourierChoice>(props.current);
  const [fromWilaya, setFromWilaya] = useState(props.fromWilaya);
  const [values, setValues] = useState<Record<string, string>>({});
  const [fieldStates, setFieldStates] = useState(props.fields);
  const [error, setError] = useState<{ field: string; message: string } | null>(
    null,
  );
  const [checkRun, setCheckRun] = useState(0); // remounts the check after a save, which then runs it
  const [pending, startTransition] = useTransition();

  const fields = COURIER_FIELDS[choice];
  const state = fieldStates[choice] ?? {};
  const needsFrom = NEEDS_FROM_WILAYA.includes(choice);
  // Parcels sent with the courier in use that will not refresh by themselves after switching.
  const leaving =
    saved.choice !== choice && saved.choice !== "none"
      ? (props.onRoad[saved.choice] ?? 0)
      : 0;

  function save() {
    startTransition(async () => {
      const res = await saveCourier({ choice, fromWilaya, values }).catch(
        () => ({ ok: false as const, error: "save" as const }),
      );
      if (!res.ok) {
        const label =
          "field" in res ? c.fields[res.field as keyof typeof c.fields] : "";
        const message =
          res.error === "missing"
            ? fill(c.errMissing, { field: label })
            : res.error === "invalid"
              ? fill(c.errInvalid, { field: label })
              : res.error === "fromWilaya"
                ? c.errFromWilaya
                : t.common.error;
        setError({ field: "field" in res ? res.field : res.error, message });
        toast.error(message);
        return;
      }
      setError(null);
      setValues({});
      setSaved({ choice, label: res.label, fromEnv: false });
      // Secrets typed now are saved: show them as saved without keeping them in the page.
      const next: FieldState = { ...state };
      for (const f of fields) {
        if (f.secret && values[f.id]?.trim()) next[f.id] = { saved: true };
        else if (!f.secret && values[f.id] !== undefined)
          next[f.id] = { value: values[f.id].trim() };
      }
      setFieldStates((all) => ({ ...all, [choice]: next }));
      toast.success(t.common.saved);
      if (res.label) setCheckRun((n) => n + 1);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Truck className="size-4" />
          {c.pickTitle}
        </CardTitle>
        <CardDescription>{c.pickDescription}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {saved.fromEnv && (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            {c.fromEnvNote}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="courierChoice" label={c.choiceLabel}>
            <NativeSelect
              id="courierChoice"
              className="w-full"
              value={choice}
              onChange={(e) => {
                setChoice(e.target.value as CourierChoice);
                setValues({});
                setError(null);
              }}
            >
              {COURIER_CHOICES.map((k) => (
                <NativeSelectOption key={k} value={k}>
                  {c.choices[k]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          {choice !== "none" && (
            <Field
              id="courierFrom"
              label={needsFrom ? c.fromWilaya : c.fromWilayaOptional}
              error={error?.field === "fromWilaya" ? error.message : undefined}
            >
              <NativeSelect
                id="courierFrom"
                className="w-full"
                value={fromWilaya}
                onChange={(e) => {
                  setFromWilaya(Number(e.target.value));
                  if (error?.field === "fromWilaya") setError(null);
                }}
                aria-invalid={error?.field === "fromWilaya"}
              >
                <NativeSelectOption value={0}>
                  {c.fromWilayaPick}
                </NativeSelectOption>
                {props.wilayas.map((w) => (
                  <NativeSelectOption key={w.code} value={w.code}>
                    {w.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
        </div>

        {fields.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) => {
              const s = state[f.id] ?? {};
              const label = c.fields[f.id as keyof typeof c.fields];
              return (
                <Field
                  key={f.id}
                  id={`courier-${f.id}`}
                  label={label}
                  error={error?.field === f.id ? error.message : undefined}
                >
                  <Input
                    id={`courier-${f.id}`}
                    dir="ltr"
                    type={f.secret ? "password" : "text"}
                    autoComplete="off"
                    placeholder={
                      f.secret ? (s.saved ? c.secretSaved : c.secretPaste) : f.placeholder
                    }
                    value={values[f.id] ?? (f.secret ? "" : (s.value ?? ""))}
                    onChange={(e) => {
                      setValues((v) => ({ ...v, [f.id]: e.target.value }));
                      if (error?.field === f.id) setError(null);
                    }}
                    aria-invalid={error?.field === f.id}
                    maxLength={500}
                  />
                </Field>
              );
            })}
          </div>
        )}

        <p className="text-xs text-muted-foreground">{c.help[choice]}</p>

        {leaving > 0 && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
            {fill(c.switchWarning, {
              count: leaving,
              courier: c.choices[saved.choice],
            })}
          </p>
        )}

        <Button disabled={pending} onClick={save}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          {pending ? t.common.saving : t.common.save}
        </Button>

        {saved.label && saved.choice === choice && (
          <CourierSection
            key={checkRun}
            label={saved.label}
            autoRun={checkRun > 0}
          />
        )}
      </CardContent>
    </Card>
  );
}

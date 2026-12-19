"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { saveMetaCapi, type MetaCapiResult } from "./pixel-actions";

/** Meta Conversions API: Purchase sent by the server when an order is confirmed. The token never comes back to the browser. */
export function MetaCapiSection({ on, testCode, hasPixel }: { on: boolean; testCode: string; hasPixel: boolean }) {
  const { t } = useI18n();
  const m = t.metaCapi;
  const [state, setState] = useState({ on, testCode });
  const [token, setToken] = useState("");
  const [code, setCode] = useState(testCode);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const changed = token.trim() !== "" || code.trim() !== state.testCode;

  function run(next: string | null, nextCode: string) {
    startTransition(async () => {
      const res: MetaCapiResult = await saveMetaCapi(next, nextCode).catch(() => ({ ok: false as const, error: "save" as const }));
      if (!res.ok) {
        const msg =
          res.error === "refused" ? fill(m.refused, { message: res.message }) : res.error === "save" ? t.common.error : m.errors[res.error];
        setError(msg);
        toast.error(msg);
        return;
      }
      setError(null);
      setState({ on: res.on, testCode: res.testCode });
      setToken("");
      setCode(res.testCode);
      toast.success(t.common.saved);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Send className="size-4" />
          {m.title}
        </CardTitle>
        <CardDescription>{m.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {state.on && (
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <CircleCheck className="size-4" />
            {m.on}
          </p>
        )}
        {!hasPixel && !state.on && <p className="text-sm text-muted-foreground">{m.errors.needPixel}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="metaToken" label={m.token} error={error ?? undefined}>
            <Input
              id="metaToken"
              type="password"
              dir="ltr"
              autoComplete="off"
              placeholder={state.on ? m.tokenSaved : "EAAB…"}
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                setError(null);
              }}
              aria-invalid={!!error}
              maxLength={512}
              disabled={!hasPixel && !state.on}
            />
          </Field>
          <Field id="metaTest" label={m.testCode}>
            <Input
              id="metaTest"
              dir="ltr"
              placeholder="TEST12345"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={24}
              disabled={!state.on && token.trim() === ""}
            />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">{m.help}</p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending || !changed} onClick={() => run(token.trim() ? token : null, code)}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            {pending ? t.common.saving : t.common.save}
          </Button>
          {state.on && (
            <Button variant="ghost" className="text-destructive" disabled={pending} onClick={() => run("", "")}>
              {m.turnOff}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

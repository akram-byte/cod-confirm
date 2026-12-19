"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Copy, KeyRound, Loader2, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { saveStoreSecret, type StoreName } from "./online-store-actions";

type StoreState = { on: boolean; lastAt: string | null };

/** Shopify and WooCommerce send their new orders here by webhook. Secrets never come back to the browser. */
export function OnlineStoresSection(props: { base: string; shopify: StoreState; woo: StoreState }) {
  const { t } = useI18n();
  const s = t.onlineStores;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Store className="size-4" />
          {s.title}
        </CardTitle>
        <CardDescription>{s.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <StoreBlock store="shopify" url={`${props.base}/api/webhooks/shopify`} initial={props.shopify} />
        <StoreBlock store="woo" url={`${props.base}/api/webhooks/woocommerce`} initial={props.woo} />
      </CardContent>
    </Card>
  );
}

function StoreBlock({ store, url, initial }: { store: StoreName; url: string; initial: StoreState }) {
  const { t } = useI18n();
  const s = t.onlineStores;
  const b = s[store];
  const [on, setOn] = useState(initial.on);
  const [secret, setSecret] = useState("");
  const [shown, setShown] = useState(false); // a generated secret is shown so it can be pasted in WooCommerce
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const id = `${store}Secret`;

  async function copy(text: string, quiet = false) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t.common.copied);
    } catch {
      if (!quiet) toast.error(t.common.error);
    }
  }

  function generate() {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const value = Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
    setSecret(value);
    setShown(true);
    setError(null);
    copy(value, true); // the key is shown anyway, so a refused copy needs no error
  }

  function save(next: string) {
    startTransition(async () => {
      const res = await saveStoreSecret(store, next).catch(() => ({ ok: false as const, error: "save" as const }));
      if (!res.ok) {
        const msg = res.error === "secret" ? s.errSecret : t.common.error;
        setError(msg);
        toast.error(msg);
        return;
      }
      setError(null);
      setOn(res.on);
      setSecret("");
      setShown(false);
      toast.success(t.common.saved);
    });
  }

  return (
    <section className="space-y-3 border-t pt-4 first:border-t-0 first:pt-0">
      <h3 className="font-medium">{b.name}</h3>
      {on ? (
        <p className="flex items-center gap-2 text-sm font-medium text-primary">
          <CircleCheck className="size-4" />
          {initial.lastAt ? fill(s.lastOrder, { date: initial.lastAt }) : s.noOrderYet}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{s.off}</p>
      )}

      <ol className="list-decimal space-y-1 ps-5 text-sm text-muted-foreground">
        {b.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>

      <Field id={`${store}Url`} label={s.url}>
        <div className="flex gap-2">
          <Input id={`${store}Url`} dir="ltr" readOnly value={url} onFocus={(e) => e.target.select()} />
          <Button type="button" variant="outline" onClick={() => copy(url)}>
            <Copy className="size-4" />
            {t.common.copy}
          </Button>
        </div>
      </Field>

      <Field id={id} label={b.secret} error={error ?? undefined}>
        <div className="flex gap-2">
          <Input
            id={id}
            dir="ltr"
            type={shown ? "text" : "password"}
            autoComplete="off"
            placeholder={on ? s.secretSaved : b.secretPlaceholder}
            value={secret}
            onChange={(e) => {
              setSecret(e.target.value);
              setError(null);
            }}
            aria-invalid={!!error}
            maxLength={200}
          />
          {store === "woo" && (
            <Button type="button" variant="outline" onClick={generate}>
              <KeyRound className="size-4" />
              {s.generate}
            </Button>
          )}
        </div>
      </Field>

      <div className="flex flex-wrap gap-2">
        <Button disabled={pending || !secret.trim()} onClick={() => save(secret)}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          {pending ? t.common.saving : t.common.save}
        </Button>
        {on && (
          <Button variant="ghost" className="text-destructive" disabled={pending} onClick={() => save("")}>
            {s.disconnect}
          </Button>
        )}
      </div>
    </section>
  );
}

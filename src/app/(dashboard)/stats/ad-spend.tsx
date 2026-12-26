"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Megaphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/client";
import { ShowMoreList } from "@/components/show-more";
import { cleanAdName } from "@/lib/campaign";
import { formatDZD } from "@/lib/money";
import { saveAdSpend } from "./actions";

export type AdEntry = { day: string; productId: string; campaign: string; amount: number };

/** What the amount is for, as one value of the list: "" general, "p:<id>" a product, "c:<name>" a campaign. */
const NEW = "new";
const targetOf = (e: Pick<AdEntry, "productId" | "campaign">) => (e.campaign ? `c:${e.campaign}` : e.productId ? `p:${e.productId}` : "");

/**
 * Daily ad spend. "All products" is the general spend; picking a campaign or a product lets
 * Stats show what that campaign or product really earns after its ads.
 */
export function AdSpendCard({
  today,
  entries,
  products,
  campaigns,
}: {
  today: string;
  entries: AdEntry[];
  products: { id: string; name: string }[];
  campaigns: string[];
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [day, setDay] = useState(today);
  const [target, setTarget] = useState("");
  // A campaign with no order yet is not in the list: its name is typed.
  const [typed, setTyped] = useState("");
  const names = target.startsWith("c:") && !campaigns.includes(target.slice(2)) ? [target.slice(2), ...campaigns] : campaigns;
  const find = (d: string, to: string) => entries.find((e) => e.day === d && targetOf(e) === to)?.amount;
  const [amount, setAmount] = useState(() => String(find(today, "") ?? ""));
  const [pending, startTransition] = useTransition();
  const total = entries.reduce((n, e) => n + e.amount, 0);
  const nameOf = new Map(products.map((p) => [p.id, p.name]));

  function pick(d: string, to: string) {
    setDay(d);
    setTarget(to);
    setAmount(String(find(d, to) ?? ""));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Megaphone className="size-4" />
          {t.stats.adTitle}
        </CardTitle>
        <CardDescription>{t.stats.adDescription}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!/^\d+$/.test(amount.trim())) {
              toast.error(t.stats.adInvalid);
              return;
            }
            const campaign = target === NEW ? cleanAdName(typed) : target.startsWith("c:") ? target.slice(2) : "";
            if (target === NEW && !campaign) {
              toast.error(t.stats.adCampaignMissing);
              return;
            }
            startTransition(async () => {
              const res = await saveAdSpend(day, amount.trim(), target.startsWith("p:") ? target.slice(2) : "", campaign).catch(() => ({ ok: false as const }));
              if (res.ok) {
                toast.success(t.stats.adSaved);
                if (target === NEW) {
                  setTyped("");
                  setTarget(`c:${campaign}`);
                }
                router.refresh();
              } else toast.error(t.common.error);
            });
          }}
        >
          <label className="grid gap-1 text-xs text-muted-foreground">
            <span>{t.stats.adDate}</span>
            <Input type="date" value={day} max={today} onChange={(e) => pick(e.target.value, target)} className="h-9 w-40" required />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            <span>{t.stats.adFor}</span>
            <NativeSelect value={target} onChange={(e) => pick(day, e.target.value)} className="h-9 w-52">
              <NativeSelectOption value="">{t.stats.adAllProducts}</NativeSelectOption>
              <NativeSelectOptGroup label={t.stats.adCampaigns}>
                {names.map((c) => (
                  <NativeSelectOption key={c} value={`c:${c}`}>
                    {c}
                  </NativeSelectOption>
                ))}
                <NativeSelectOption value={NEW}>{t.stats.adNewCampaign}</NativeSelectOption>
              </NativeSelectOptGroup>
              {products.length > 0 && (
                <NativeSelectOptGroup label={t.stats.adProducts}>
                  {products.map((p) => (
                    <NativeSelectOption key={p.id} value={`p:${p.id}`}>
                      {p.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelectOptGroup>
              )}
            </NativeSelect>
          </label>
          {target === NEW && (
            <label className="grid gap-1 text-xs text-muted-foreground">
              <span>{t.stats.adCampaignName}</span>
              <Input dir="auto" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={120} className="h-9 w-52" />
            </label>
          )}
          <label className="grid gap-1 text-xs text-muted-foreground">
            <span>{t.stats.adAmount}</span>
            <Input
              inputMode="numeric"
              dir="ltr"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
              className="h-9 w-36 rtl:text-right"
              placeholder="0"
            />
          </label>
          <Button type="submit" className="h-9" disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            {t.stats.adSave}
          </Button>
        </form>

        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.stats.adNone}</p>
        ) : (
          <div>
            <div className="mb-2 flex justify-between text-sm font-medium">
              <span>{t.stats.adTotal}</span>
              <span className="tabular-nums">{formatDZD(total, locale)}</span>
            </div>
            <ShowMoreList first={8} className="text-sm">
              {entries.map((e) => (
                <li key={`${e.day}-${targetOf(e)}`}>
                  <button
                    type="button"
                    onClick={() => pick(e.day, targetOf(e))}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start hover:bg-muted/50"
                  >
                    <span className="min-w-0 truncate">
                      <span className="tabular-nums">{e.day.split("-").reverse().join("/")}</span>
                      <bdi className="ms-3 text-muted-foreground">{e.campaign ? e.campaign : e.productId ? (nameOf.get(e.productId) ?? "—") : t.stats.adAllProducts}</bdi>
                    </span>
                    <span className="shrink-0 tabular-nums">{formatDZD(e.amount, locale)}</span>
                  </button>
                </li>
              ))}
            </ShowMoreList>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

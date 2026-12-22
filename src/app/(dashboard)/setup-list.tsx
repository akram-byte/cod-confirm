"use client";

import { useTransition } from "react";
import Link from "next/link";
import { Circle, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { updateSetup } from "./settings/store-actions";

export type SetupStep = { key: "name" | "product" | "fees" | "courier" | "telegram" | "order"; done: boolean; href: string };

/** First days of a new shop: what is left to set up, each line opening the right screen. */
export function SetupList({ steps }: { steps: SetupStep[] }) {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const update = (change: "feesChecked" | "hide") =>
    startTransition(async () => {
      const res = await updateSetup(change).catch(() => ({ ok: false }));
      if (!res.ok) toast.error(t.common.error);
    });

  // Only what is left: a finished step needs no line.
  const left = steps.filter((s) => !s.done);

  return (
    <section data-list-only className="mb-3 shrink-0 flex items-center gap-x-6 rounded-lg border bg-card px-4 py-1.5 max-md:gap-1 max-md:py-1 max-md:ps-3 max-md:pe-1">
        <h2 className="text-[15px] font-semibold max-md:sr-only">
          {t.setup.title}{" "}
          <span className="font-normal text-muted-foreground">
            ({fill(t.setup.progress, { done: steps.length - left.length, total: steps.length })})
          </span>
        </h2>
      <ul className="flex min-w-0 flex-1 items-center gap-x-6 md:flex-wrap">
        {left.map((s) => (
          <li key={s.key} className="flex min-w-0 items-center gap-3 max-md:w-full max-md:justify-between max-md:not-first:hidden">
            <Link href={s.href} className="flex min-h-10 min-w-0 items-center gap-2 text-[15px] text-primary underline-offset-4 hover:underline">
              <Circle className="size-4 shrink-0" />
              <span className="truncate">{t.setup.steps[s.key]}</span>
            </Link>
            {s.key === "fees" && (
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => update("feesChecked")}>
                {t.setup.feesOk}
              </Button>
            )}
          </li>
        ))}
      </ul>
        <Button type="button" variant="ghost" size="sm" className="ms-auto text-muted-foreground max-md:size-9" aria-label={t.setup.hide} disabled={pending} onClick={() => update("hide")}>
          <X className="size-4 md:hidden" />
          <span className="max-md:hidden">{t.setup.hide}</span>
        </Button>
    </section>
  );
}

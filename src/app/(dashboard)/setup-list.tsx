"use client";

import { useTransition } from "react";
import Link from "next/link";
import { Circle } from "lucide-react";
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
    <section data-list-only className="mb-3 shrink-0 flex flex-wrap items-center gap-x-6 gap-y-1 rounded-lg border bg-card px-4 py-1.5">
        <h2 className="text-[15px] font-semibold">
          {t.setup.title}{" "}
          <span className="font-normal text-muted-foreground">
            ({fill(t.setup.progress, { done: steps.length - left.length, total: steps.length })})
          </span>
        </h2>
      <ul className="flex flex-wrap items-center gap-x-6">
        {left.map((s) => (
          <li key={s.key} className="flex items-center gap-3">
            <Link href={s.href} className="flex min-h-10 items-center gap-2 text-[15px] text-primary underline-offset-4 hover:underline">
              <Circle className="size-4 shrink-0" />
              {t.setup.steps[s.key]}
            </Link>
            {s.key === "fees" && (
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => update("feesChecked")}>
                {t.setup.feesOk}
              </Button>
            )}
          </li>
        ))}
      </ul>
        <Button type="button" variant="ghost" size="sm" className="ms-auto text-muted-foreground" disabled={pending} onClick={() => update("hide")}>
          {t.setup.hide}
        </Button>
    </section>
  );
}

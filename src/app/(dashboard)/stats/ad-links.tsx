"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { META_PARAMS, TIKTOK_PARAMS } from "@/lib/campaign";

/** The line to paste once in each ad, so its orders carry the campaign name. Open until a first order does. */
export function AdLinks({ open }: { open: boolean }) {
  const { t } = useI18n();
  const c = t.campaigns.setup;
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t.common.copied);
    } catch {
      toast.error(t.common.error);
    }
  }
  return (
    <details open={open} className="rounded-lg border bg-card p-4">
      <summary className="cursor-pointer rounded text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">{c.title}</summary>
      <div className="mt-3 space-y-4">
        {[
          { name: "Facebook / Instagram", where: c.meta, value: META_PARAMS },
          { name: "TikTok", where: c.tiktok, value: TIKTOK_PARAMS },
        ].map((p) => (
          <div key={p.name}>
            <h3 className="text-sm font-medium">
              <bdi>{p.name}</bdi>
            </h3>
            <p className="mb-1.5 text-sm text-muted-foreground">{p.where}</p>
            <div className="flex items-center gap-2">
              <code dir="ltr" className="min-w-0 flex-1 rounded-md bg-muted/60 px-2 py-1.5 text-left text-xs break-all">
                {p.value}
              </code>
              <Button type="button" variant="outline" className="h-10 shrink-0" onClick={() => copy(p.value)}>
                <Copy className="size-4" />
                {t.common.copy}
              </Button>
            </div>
          </div>
        ))}
        <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
          <li>{c.stores}</li>
          <li>{c.rename}</li>
        </ul>
      </div>
    </details>
  );
}

"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Ban } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { fill } from "@/i18n/config";
import { useI18n } from "@/i18n/client";
import { setRefuseBlacklisted } from "./store-actions";

/** Off: orders of blacklisted customers arrive with a red warning. On: the order form refuses them. */
export function BlacklistSection({ refuse, count }: { refuse: boolean; count: number }) {
  const { t } = useI18n();
  const b = t.blacklistSettings;
  const [on, setOn] = useState(refuse);
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    startTransition(async () => {
      setOn(next);
      const res = await setRefuseBlacklisted(next).catch(() => ({ ok: false }));
      if (res.ok) return void toast.success(next ? b.turnedOn : b.turnedOff);
      setOn(!next);
      toast.error(t.common.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Ban className="size-4" />
          {b.title}
        </CardTitle>
        <CardDescription>{b.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-center justify-between gap-4 rounded-lg border p-3">
          <span>
            <span className="block text-sm font-medium">{b.refuse}</span>
            <span className="block text-sm text-muted-foreground">{b.refuseHint}</span>
          </span>
          <Switch checked={on} disabled={pending} onCheckedChange={change} />
        </label>
        <p className="text-sm text-muted-foreground">{b.scope}</p>
        <Link href="/customers?filter=blacklisted" className="inline-block text-sm font-medium text-primary hover:underline">
          {fill(b.seeList, { count })}
        </Link>
      </CardContent>
    </Card>
  );
}

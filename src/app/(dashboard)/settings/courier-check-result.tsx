"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { cn } from "@/lib/utils";
import type { CourierCheck } from "@/lib/courier";

/** Keeps a French name ("16 Alger") in one piece inside an Arabic sentence. */
const iso = (text: string) => `\u2068${text}\u2069`;

/** What the courier answered: wilayas, communes and offices, compared with ours. */
export function CourierCheckResult({ result: r }: { result: CourierCheck }) {
  const { t } = useI18n();
  const good = r.missing.length === 0 && r.homeDesks !== null;
  return (
    <div className="space-y-3 text-sm">
      <p
        className={cn(
          "flex items-center gap-2 font-medium",
          good ? "text-foreground" : "text-destructive",
        )}
      >
        {good ? (
          <CircleCheck className="size-4 text-primary" />
        ) : (
          <CircleAlert className="size-4" />
        )}
        {good ? t.courierSettings.allGood : t.courierSettings.needsWork}
      </p>
      <ul className="space-y-1 text-muted-foreground">
        <li>
          {fill(t.courierSettings.connected, {
            courier: iso(r.courier),
            count: r.courierWilayas,
          })}
        </li>
        <li>
          {r.communesChecked === false
            ? t.courierSettings.communesUnchecked
            : fill(t.courierSettings.communes, {
                matched: r.matched,
                total: r.communes,
              })}
        </li>
        {r.moved > 0 && (
          <li>{fill(t.courierSettings.moved, { count: r.moved })}</li>
        )}
        <li>
          {r.homeDesks === null
            ? fill(t.courierSettings.homeMissing, {
                wilaya: iso(r.homeWilaya),
              })
            : fill(t.courierSettings.homeDesks, {
                wilaya: iso(r.homeWilaya),
                count: r.homeDesks,
              })}
        </li>
      </ul>
      {r.missing.length > 0 && (
        <details className="rounded-lg border">
          <summary className="cursor-pointer px-3 py-2 font-medium">
            {fill(t.courierSettings.missing, { count: r.missing.length })}
          </summary>
          <p className="px-3 pb-2 text-muted-foreground">
            {t.courierSettings.missingHelp}
          </p>
          <ul
            className="divide-y border-t"
            dir="ltr"
          >
            {r.missing.map((m) => (
              <li
                key={`${m.wilaya}-${m.commune}`}
                className="flex justify-between gap-3 px-3 py-1.5"
              >
                <span>{m.commune}</span>
                <span className="text-muted-foreground">{m.wilaya}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

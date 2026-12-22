"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { PublicOrderForm, type OrderFormProps } from "./order-form";

/** The photos above the form: picking a colour in the form shows its photo. */
export function ProductView({ photos, header, soldOut, ...form }: { photos: { id: string; color: string }[]; header: React.ReactNode; soldOut: string | null } & Omit<OrderFormProps, "onColor">) {
  const { t } = useI18n();
  const [shown, setShown] = useState(0);
  const photo = photos[shown];
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {photo && (
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/photos/${photo.id}`} alt={form.product.name} fetchPriority="high" className="aspect-square w-full bg-muted object-contain" />
          {photos.length > 1 && (
            <ul className="flex gap-2 overflow-x-auto p-3 [scrollbar-width:none]">
              {photos.map((p, i) => (
                <li key={p.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setShown(i)}
                    aria-label={fill(t.products.photoN, { n: i + 1 })}
                    aria-pressed={i === shown}
                    className={cn("block size-14 overflow-hidden rounded-md border-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", i === shown ? "border-primary" : "border-transparent")}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/photos/${p.id}?s`} alt="" className="size-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {header}
      <div className="relative p-5">
        {soldOut ? (
          <p className="rounded-md bg-muted px-4 py-3 text-[15px]">{soldOut}</p>
        ) : (
          <PublicOrderForm
            {...form}
            onColor={(color) => {
              const i = photos.findIndex((p) => p.color === color);
              if (i >= 0) setShown(i);
            }}
          />
        )}
      </div>
    </div>
  );
}

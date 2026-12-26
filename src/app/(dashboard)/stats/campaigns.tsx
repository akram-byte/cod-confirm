import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Dictionary } from "@/i18n/ar";
import type { Locale } from "@/i18n/config";
import { fill } from "@/i18n/config";
import { formatDZD } from "@/lib/money";
import type { CampaignRow, Verdict } from "@/lib/campaign-report";
import { cn } from "@/lib/utils";

const PILL: Record<Verdict, string> = {
  winning: "bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]",
  losing: "bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]",
  early: "bg-muted text-muted-foreground",
  noSpend: "bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]",
};

const COUNTS = ["orders", "delivered", "returned", "cancelled", "open"] as const;

/** Per ad campaign: what its delivered orders really left after returns and ads. */
export function Campaigns({ rows, t, locale }: { rows: CampaignRow[]; t: Dictionary; locale: Locale }) {
  const c = t.campaigns;
  const money = (n: number | null) => (n === null ? "—" : formatDZD(n, locale));
  const named = rows.some((r) => r.campaign);

  const pill = (v: Verdict | null) =>
    v && <span className={cn("inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-medium", PILL[v])}>{c.verdict[v]}</span>;
  const title = (r: CampaignRow) => (r.campaign ? <bdi>{r.campaign}</bdi> : c.unknown);
  // Zeros are left out, except the delivered ones: that is the number to look at.
  const line = (r: Record<(typeof COUNTS)[number], number>) =>
    COUNTS.filter((k) => r[k] > 0 || k === "orders" || k === "delivered")
      .map((k) => fill(c.line[k], { count: r[k] }))
      .join(" · ");
  // Without its spend, the number is what the orders brought, not a profit.
  const result = (r: CampaignRow) => <span className={cn("font-semibold tabular-nums", r.profit < 0 && "text-negative")}>{money(r.profit)}</span>;
  const ads = (r: CampaignRow) =>
    r.adList.length > 0 && (
      <details className="mt-1 text-sm font-normal">
        <summary className="w-fit cursor-pointer rounded text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {fill(c.showAds, { count: r.adList.length })}
        </summary>
        <ul className="mt-1 space-y-1.5 border-s-2 ps-3">
          {r.adList.map((a) => (
            <li key={a.name}>
              <bdi className="font-medium">{a.name}</bdi>
              <span className="block text-muted-foreground tabular-nums">
                {line(a)} · {fill(c.beforeAds, { amount: money(a.margin - a.returns) })}
              </span>
            </li>
          ))}
        </ul>
      </details>
    );

  return (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="text-base font-semibold">{c.title}</h2>
      <p className="mt-1 mb-3 text-sm text-muted-foreground">{c.description}</p>
      {!named ? (
        <p className="rounded-md border border-dashed px-3 py-2.5 text-sm text-muted-foreground">{c.empty}</p>
      ) : (
        <>
          <ul className="divide-y md:hidden">
            {rows.map((r) => (
              <li key={r.campaign} className="py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 font-medium break-words">{title(r)}</span>
                  {result(r)}
                </div>
                <div className="mt-1 flex items-center justify-between gap-3">
                  <span className="text-sm text-muted-foreground tabular-nums">{line(r)}</span>
                  {pill(r.verdict)}
                </div>
                {r.ads > 0 && (
                  <p className="text-sm tabular-nums">
                    <span className="text-muted-foreground">{c.ads}:</span> {money(r.ads)}
                    {r.adsPerDelivered !== null && (
                      <>
                        {" · "}
                        <span className="text-muted-foreground">{c.perDelivered}:</span> {money(r.adsPerDelivered)}
                      </>
                    )}
                  </p>
                )}
                {ads(r)}
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{c.campaign}</TableHead>
                  <TableHead className="text-end">{c.ads}</TableHead>
                  <TableHead className="text-end">{c.perDelivered}</TableHead>
                  <TableHead className="text-end">{c.profit}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.campaign} className="align-top">
                    <TableCell className="font-medium whitespace-normal">
                      <span className="break-words">{title(r)}</span>
                      <div className="text-xs font-normal text-muted-foreground tabular-nums">{line(r)}</div>
                      {ads(r)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">{r.ads > 0 ? money(r.ads) : "—"}</TableCell>
                    <TableCell className="text-end tabular-nums">{money(r.adsPerDelivered)}</TableCell>
                    <TableCell className="text-end">{result(r)}</TableCell>
                    <TableCell className="text-end">{pill(r.verdict)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{c.note}</p>
        </>
      )}
    </section>
  );
}

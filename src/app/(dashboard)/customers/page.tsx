import type { Metadata } from "next";
import Link from "next/link";
import { Segmented } from "@/components/segmented";
import { Search, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/empty-state";
import { PageIntro } from "@/components/page-intro";
import { Pager } from "@/components/pager";
import { RiskBadge } from "@/components/risk-badge";
import { db } from "@/lib/db";
import { RISK_CANCELS, RISK_RETURNS, riskOf, statsFor } from "@/lib/customers";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getDictionary, getLocale } from "@/i18n/server";
import { fill } from "@/i18n/config";
import type { Prisma } from "@/generated/prisma/client";

const PAGE_SIZE = 20;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.pages.customers.title };
}

function str(v: string | string[] | undefined) {
  return typeof v === "string" ? v.trim() : "";
}

/** Customer ids with enough returns or cancellations to be "risky". */
async function riskyIds() {
  const [returned, cancelled] = await Promise.all([
    db.order.groupBy({
      by: ["customerId"],
      where: { status: "RETURNED" },
      _count: { _all: true },
      having: { customerId: { _count: { gte: RISK_RETURNS } } },
    }),
    db.order.groupBy({
      by: ["customerId"],
      where: { status: "CANCELLED" },
      _count: { _all: true },
      having: { customerId: { _count: { gte: RISK_CANCELS } } },
    }),
  ]);
  return [...new Set([...returned, ...cancelled].map((g) => g.customerId))];
}

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const sp = await searchParams;
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const q = str(sp.q);
  const filter = str(sp.filter);
  const page = Math.max(1, Number(str(sp.page)) || 1);

  const and: Prisma.CustomerWhereInput[] = [];
  if (q) {
    const digits = q.replace(/[\s\-+]/g, "").replace(/^213/, "0");
    and.push({
      OR: [{ name: { contains: q, mode: "insensitive" } }, ...(/^\d+$/.test(digits) ? [{ phone: { contains: digits } }] : [])],
    });
  }
  if (filter === "blacklisted") and.push({ blacklisted: true });
  if (filter === "risky") and.push({ OR: [{ blacklisted: true }, { id: { in: await riskyIds() } }] });
  const where: Prisma.CustomerWhereInput = { AND: and };

  const [customers, total] = await Promise.all([
    db.customer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { orders: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } },
    }),
    db.customer.count({ where }),
  ]);
  const stats = await statsFor(customers.map((c) => c.id));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const rows = customers.map((c) => {
    const s = stats.get(c.id) ?? { total: 0, delivered: 0, returned: 0, cancelled: 0 };
    return { ...c, stats: s, risk: riskOf(c.blacklisted, s), lastOrder: c.orders[0]?.createdAt };
  });

  const href = (patch: Record<string, string>) => {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (filter) next.set("filter", filter);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const s = next.toString();
    return s ? `/customers?${s}` : "/customers";
  };

  const tabs = [
    { key: "", label: t.customers.filterAll },
    { key: "risky", label: t.customers.filterRisky },
    { key: "blacklisted", label: t.customers.filterBlacklisted },
  ];

  return (
    <div>
      <PageIntro title={t.pages.customers.title}>
        <form action="/customers" className="relative w-full md:w-64">
          {filter && <input type="hidden" name="filter" value={filter} />}
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" type="search" enterKeyHint="search" defaultValue={q} placeholder={t.customers.searchPlaceholder} className="h-11 ps-9 md:h-10" aria-label={t.common.search} />
        </form>
        <Segmented
          label={t.pages.customers.title}
          value={filter || "all"}
          items={tabs.map((tab) => ({ key: tab.key || "all", label: tab.label, href: href({ filter: tab.key, page: "" }) }))}
        />
      </PageIntro>

      {rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t.customers.emptyTitle}
          description={q || filter ? t.customers.emptyFiltered : t.customers.emptyText}
        />
      ) : (
        <div className="rounded-lg border bg-card">
          <ul className="md:hidden">
            {rows.map((c) => (
              <li key={c.id} className="border-b last:border-b-0">
                <Link href={`/customers/${c.id}`} className="block px-3.5 py-2 active:bg-muted">
                  <span className="flex items-center justify-between gap-2">
                    <bdi className="truncate text-base font-semibold">{c.name}</bdi>
                    <RiskBadge risk={c.risk} labels={t.risk} />
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2 text-sm text-muted-foreground">
                    <span dir="ltr">{c.phone}</span>
                    <span className="flex gap-3 tabular-nums">
                      {c.stats.returned > 0 && (
                        <span className="text-negative">
                          {t.customers.columns.returned}: {c.stats.returned}
                        </span>
                      )}
                      <span>
                        {t.customers.columns.orders}: {c.stats.total}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">{t.customers.columns.customer}</TableHead>
                  <TableHead className="text-end">{t.customers.columns.orders}</TableHead>
                  <TableHead className="text-end">{t.customers.columns.delivered}</TableHead>
                  <TableHead className="text-end">{t.customers.columns.returned}</TableHead>
                  <TableHead className="text-end">{t.customers.columns.cancelled}</TableHead>
                  <TableHead className="pe-4 text-end">{t.customers.columns.lastOrder}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((c) => (
                  <TableRow key={c.id} className="relative">
                    <TableCell className="ps-4">
                      <div className="flex items-center gap-2">
                        <Link href={`/customers/${c.id}`} className="font-medium after:absolute after:inset-0 hover:underline">
                          {c.name}
                        </Link>
                        <RiskBadge risk={c.risk} labels={t.risk} />
                      </div>
                      <bdi dir="ltr" className="text-[13px] text-muted-foreground">
                        {c.phone}
                      </bdi>
                    </TableCell>
                    <TableCell className="text-end tabular-nums">{c.stats.total}</TableCell>
                    <TableCell className="text-end tabular-nums">{c.stats.delivered}</TableCell>
                    <TableCell className={cn("text-end tabular-nums", c.stats.returned > 0 && "font-medium text-negative")}>{c.stats.returned}</TableCell>
                    <TableCell className={cn("text-end tabular-nums", c.stats.cancelled === 0 && "text-muted-foreground")}>{c.stats.cancelled}</TableCell>
                    <TableCell className="pe-4 text-end text-muted-foreground tabular-nums">{c.lastOrder ? formatDate(c.lastOrder, locale) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pager page={page} pages={pages} count={fill(t.customers.count, { count: total })} href={(n) => href({ page: String(n) })} t={t} />
        </div>
      )}
    </div>
  );
}

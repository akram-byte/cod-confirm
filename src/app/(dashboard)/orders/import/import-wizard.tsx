"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CircleCheck, FileSpreadsheet, Loader2, TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { fill } from "@/i18n/config";
import { useI18n } from "@/i18n/client";
import { IMPORT_FIELDS, MAX_FILE, MAX_ROWS, type Columns, type ImportField, type SheetTab } from "@/lib/import/columns";
import type { ImportInput, Preview, PreviewRow } from "@/lib/import/orders";
import { formatDZD } from "@/lib/money";
import { cn } from "@/lib/utils";
import { checkSheet, readSheet, saveLines } from "./actions";

const NEW_PRODUCT = "new"; // same word as lib/import/orders.ts
const GROUP = 40; // lines saved per request
const PAGE = 100; // lines shown at once
const SELECT = "w-full [&_select]:h-11 [&_select]:text-[15px] md:[&_select]:h-10";
const CARD = "rounded-lg border bg-card p-4";

type Choices = Pick<ImportInput, "columns" | "productId" | "products" | "wilayas" | "phones">;
type View = "ready" | "fix" | "duplicate";

const viewOf = (r: PreviewRow): View => (r.problems.length > 0 ? "fix" : r.duplicate !== null ? "duplicate" : "ready");

/** A, B, … Z, AA: the column names of Excel. */
const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

export function ImportWizard({ products, wilayas }: { products: { id: string; name: string }[]; wilayas: { code: number; label: string }[] }) {
  const { t, locale } = useI18n();
  const ti = t.orders.import;
  const fileRef = useRef<HTMLInputElement>(null);
  const asked = useRef(0); // the last check sent: an older answer is dropped
  const [file, setFile] = useState<{ name: string; id: string; tabs: SheetTab[] } | null>(null);
  const [tabNo, setTabNo] = useState(0);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [view, setView] = useState<View>("ready");
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState<"read" | "check" | "save" | null>(null);
  const [progress, setProgress] = useState({ done: 0, count: 0 });
  const [error, setError] = useState("");
  const [finished, setFinished] = useState<number | null>(null);

  const tab = file?.tabs[tabNo];

  /** Only the cells of the chosen columns are sent. */
  const inputFor = (sheet: SheetTab, c: Choices, only?: Set<number>): ImportInput => {
    const used = new Set(Object.values(c.columns));
    return {
      ...c,
      rows: sheet.rows.filter((r) => !only || only.has(r.line)).map((r) => ({ line: r.line, cells: r.cells.map((v, i) => (used.has(i) ? v : "")) })),
    };
  };

  async function check(sheet: SheetTab, next: Choices) {
    const n = ++asked.current;
    setChoices(next);
    setBusy("check");
    setError("");
    const result = await checkSheet(inputFor(sheet, next)).catch(() => null);
    if (n !== asked.current) return;
    setBusy(null);
    if (result) setPreview(result);
    else setError(t.common.error);
  }

  function openTab(sheet: SheetTab, i: number) {
    setTabNo(i);
    setPreview(null);
    setPicked({});
    setView("ready");
    setShown(PAGE);
    check(sheet, { columns: sheet.columns, productId: products.length === 1 ? products[0].id : "", products: {}, wilayas: {}, phones: {} });
  }

  async function open(f: File | undefined) {
    if (!f) return;
    setError("");
    if (f.size > MAX_FILE) return setError(ti.errors.size);
    setBusy("read");
    const body = new FormData();
    body.set("file", f);
    const result = await readSheet(body).catch(() => ({ ok: false as const, error: "read" as const }));
    setBusy(null);
    if (!result.ok) return setError(ti.errors[result.error]);
    // Start on the sheet that has phone numbers.
    const first = Math.max(0, result.tabs.findIndex((x) => x.columns.phone !== undefined));
    setFile({ name: f.name, id: crypto.randomUUID(), tabs: result.tabs });
    openTab(result.tabs[first], first);
  }

  function restart() {
    asked.current++;
    setFile(null);
    setChoices(null);
    setPreview(null);
    setFinished(null);
    setError("");
    setBusy(null);
  }

  const isPicked = (r: PreviewRow) => r.problems.length === 0 && (picked[r.line] ?? r.duplicate === null);
  const chosen = preview?.rows.filter(isPicked) ?? [];

  async function save() {
    if (!file || !tab || !choices || chosen.length === 0) return;
    const lines = chosen.map((r) => r.line);
    setBusy("save");
    setError("");
    for (let i = 0; i < lines.length; i += GROUP) {
      setProgress({ done: i, count: lines.length });
      const r = await saveLines(inputFor(tab, choices, new Set(lines.slice(i, i + GROUP))), `${file.id}-${tabNo}`).catch(() => ({ ok: false }));
      if (!r.ok) {
        setBusy(null);
        return setError(fill(ti.stopped, { done: i, count: lines.length }));
      }
    }
    setBusy(null);
    setFinished(lines.length);
  }

  const failed = error && (
    <p role="alert" className="flex items-start gap-2 text-[15px] text-destructive">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      {error}
    </p>
  );

  if (finished !== null) {
    return (
      <div className={cn(CARD, "flex flex-col items-center py-12 text-center")} role="status">
        <CircleCheck className="mb-3 size-8 text-primary" strokeWidth={1.6} />
        <h2 className="text-[17px] font-semibold">{fill(ti.doneTitle, { count: finished })}</h2>
        <p className="mt-1 text-[15px] text-muted-foreground">{ti.doneText}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link href="/confirmation" className={cn(buttonVariants(), "h-11 px-4 text-[15px]")}>
            {ti.startCalling}
          </Link>
          <Button variant="outline" className="h-11 px-4 text-[15px]" onClick={restart}>
            {ti.another}
          </Button>
        </div>
      </div>
    );
  }

  if (!file || !tab || !choices) {
    return (
      <div className="grid gap-3">
        <div
          className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-12 text-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy) open(e.dataTransfer.files[0]);
          }}
        >
          <FileSpreadsheet aria-hidden className="mb-3 size-7 text-muted-foreground" strokeWidth={1.6} />
          <input
            ref={fileRef}
            type="file"
            aria-label={ti.choose}
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => {
              open(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button className="h-11 px-5 text-base" disabled={busy !== null} onClick={() => fileRef.current?.click()}>
            {busy === "read" && <Loader2 className="size-4 animate-spin" />}
            {busy === "read" ? ti.reading : ti.choose}
          </Button>
          <p className="mt-3 max-w-md text-sm text-muted-foreground">{ti.formats}</p>
        </div>
        {failed}
        <p className="text-sm text-muted-foreground">{ti.google}</p>
      </div>
    );
  }

  const columnNames = tab.headers.map((h, i) => {
    const sample = tab.rows.find((r) => r.cells[i])?.cells[i] ?? "";
    return { i, empty: !h && !sample, label: `${h || fill(ti.column, { letter: letter(i) })}${sample ? ` (${sample.slice(0, 24)})` : ""}` };
  });
  const setColumn = (f: ImportField, v: string) => {
    const columns: Columns = { ...choices.columns };
    if (v === "") delete columns[f];
    else columns[f] = Number(v);
    check(tab, { ...choices, columns });
  };
  const locked = busy === "save";
  const rows = preview?.rows.filter((r) => viewOf(r) === view) ?? [];
  const count = (v: View) => preview?.rows.filter((r) => viewOf(r) === v).length ?? 0;

  return (
    <fieldset disabled={locked} className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <FileSpreadsheet className="size-5 shrink-0 text-muted-foreground" />
        <bdi className="min-w-0 truncate text-[15px] font-medium">{file.name}</bdi>
        {file.tabs.length > 1 && (
          <NativeSelect aria-label={ti.sheet} className="[&_select]:h-10 [&_select]:text-[15px]" value={tabNo} onChange={(e) => openTab(file.tabs[Number(e.target.value)], Number(e.target.value))}>
            {file.tabs.map((x, i) => (
              <NativeSelectOption key={i} value={i}>
                {x.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        <Button variant="ghost" className="h-10 px-3 text-[15px]" onClick={restart}>
          {ti.otherFile}
        </Button>
      </div>
      {tab.cut > 0 && <p className="text-sm text-[var(--pill-warning-ink)]">{fill(ti.cut, { max: MAX_ROWS, count: tab.cut })}</p>}

      <section className={CARD}>
        <h2 className="text-[17px] font-semibold">{ti.columnsTitle}</h2>
        <p className="mb-3 text-sm text-muted-foreground">{ti.columnsHint}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {IMPORT_FIELDS.map((f) => (
            <label key={f} className="grid min-w-0 gap-1 text-sm">
              <span className={cn(choices.columns[f] === undefined && "text-muted-foreground")}>{ti.fields[f]}</span>
              <NativeSelect className={cn(SELECT, choices.columns[f] === undefined && "[&_select]:text-muted-foreground")} value={choices.columns[f] ?? ""} onChange={(e) => setColumn(f, e.target.value)}>
                <NativeSelectOption value="">{ti.none}</NativeSelectOption>
                {columnNames
                  .filter((c) => !c.empty)
                  .map((c) => (
                    <NativeSelectOption key={c.i} value={c.i}>
                      {c.label}
                    </NativeSelectOption>
                  ))}
              </NativeSelect>
            </label>
          ))}
        </div>
        {(choices.columns.product === undefined || preview?.rows.some((r) => r.problems.includes("product")) || choices.productId) && products.length > 0 && (
          <label className="mt-4 grid max-w-sm gap-1 border-t pt-3 text-sm">
            <span>{ti.productForAll}</span>
            <NativeSelect className={SELECT} value={choices.productId} onChange={(e) => check(tab, { ...choices, productId: e.target.value })}>
              <NativeSelectOption value="">{ti.pick}</NativeSelectOption>
              {products.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
        )}
      </section>

      {preview && preview.products.length > 0 && (
        <Fixes title={ti.unknownProducts} hint={ti.unknownProductsHint}>
          {preview.products.map((p) => (
            <Fix key={p.text} text={p.text} count={fill(ti.lines, { count: p.count })}>
              <NativeSelect aria-label={p.text} className={SELECT} value={p.value} onChange={(e) => check(tab, { ...choices, products: { ...choices.products, [p.text]: e.target.value } })}>
                <NativeSelectOption value={NEW_PRODUCT}>{ti.newProduct}</NativeSelectOption>
                {products.map((x) => (
                  <NativeSelectOption key={x.id} value={x.id}>
                    {x.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Fix>
          ))}
        </Fixes>
      )}
      {preview && preview.wilayas.length > 0 && (
        <Fixes title={ti.unknownWilayas}>
          {preview.wilayas.map((w) => (
            <Fix key={w.text} text={w.text || ti.emptyCell} count={fill(ti.lines, { count: w.count })}>
              <NativeSelect
                aria-label={w.text || ti.emptyCell}
                className={SELECT}
                value={w.value ?? ""}
                onChange={(e) => {
                  const next = { ...choices.wilayas };
                  if (e.target.value) next[w.text] = Number(e.target.value);
                  else delete next[w.text];
                  check(tab, { ...choices, wilayas: next });
                }}
              >
                <NativeSelectOption value="">{ti.pick}</NativeSelectOption>
                {wilayas.map((x) => (
                  <NativeSelectOption key={x.code} value={x.code}>
                    {x.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Fix>
          ))}
        </Fixes>
      )}

      {preview && (
        <section className="min-w-0 rounded-lg border bg-card">
          <div className="flex flex-wrap items-center gap-1 border-b p-2">
            {(["ready", "fix", "duplicate"] as const).map((v) => (
              <Button
                key={v}
                variant="ghost"
                aria-pressed={view === v}
                className={cn("h-10 px-3 text-[15px]", view === v && "bg-accent text-accent-foreground")}
                onClick={() => {
                  setView(v);
                  setShown(PAGE);
                }}
              >
                {ti.tabs[v]} <span className="tabular-nums">{count(v)}</span>
              </Button>
            ))}
            {busy === "check" && <Loader2 className="ms-2 size-4 animate-spin text-muted-foreground" />}
          </div>
          {rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-[15px] text-muted-foreground">{ti.tabEmpty}</p>
          ) : (
            <>
              {view !== "fix" && (
                <label className="flex items-center gap-3 border-b px-4 py-2.5 text-sm text-muted-foreground">
                  <input
                    type="checkbox"
                    className="size-[18px] accent-primary"
                    checked={rows.every(isPicked)}
                    onChange={(e) => setPicked({ ...picked, ...Object.fromEntries(rows.map((r) => [r.line, e.target.checked])) })}
                  />
                  {ti.selectAll}
                </label>
              )}
              <ul>
                {rows.slice(0, shown).map((r) => (
                  <li key={r.line} className="flex items-start gap-3 border-b px-4 py-2.5 last:border-b-0">
                    {view !== "fix" && (
                      <input
                        type="checkbox"
                        aria-label={`${fill(ti.line, { n: r.line })} ${r.name}`}
                        className="mt-1 size-[18px] shrink-0 accent-primary"
                        checked={isPicked(r)}
                        onChange={(e) => setPicked({ ...picked, [r.line]: e.target.checked })}
                      />
                    )}
                    <div className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 md:grid-cols-[1.1fr_1.2fr_1.2fr_auto]">
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-medium">
                          <bdi>{r.name}</bdi>
                        </div>
                        <bdi dir="ltr" className="text-sm text-muted-foreground tabular-nums">
                          {r.phone}
                        </bdi>
                      </div>
                      <div className="min-w-0 text-[15px]">
                        <bdi className="break-words">
                          {r.product || "—"}
                          {r.quantity > 1 && ` ×${r.quantity}`}
                        </bdi>
                      </div>
                      <div className="min-w-0 text-[15px]">{r.place || "—"}</div>
                      <div className="text-[15px] font-medium tabular-nums md:text-end">{formatDZD(r.total, locale)}</div>
                      <p className="flex flex-wrap gap-x-3 text-[13px] text-muted-foreground md:col-span-4">
                        <span className="tabular-nums">{fill(ti.line, { n: r.line })}</span>
                        {r.problems.map((p) => (
                          <span key={p} className="font-medium text-destructive">
                            {ti.problems[p]}
                          </span>
                        ))}
                        {r.warnings.map((w) => (
                          <span key={w}>{ti.warnings[w]}</span>
                        ))}
                        {r.duplicate !== null && (
                          <span className="font-medium text-[var(--pill-warning-ink)]">
                            {r.duplicate ? fill(ti.duplicateOf, { number: `#${r.duplicate}` }) : ti.duplicateInFile}
                          </span>
                        )}
                      </p>
                      {r.problems.includes("phone") && (
                        <Input
                          type="tel"
                          dir="ltr"
                          inputMode="tel"
                          aria-label={`${ti.correctPhone} ${r.name}`}
                          placeholder={ti.correctPhone}
                          defaultValue={r.phone}
                          className="mt-1 h-10 max-w-56 text-[15px] md:col-span-4"
                          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                          onBlur={(e) => {
                            const v = e.target.value.trim();
                            if (v !== r.phone) check(tab, { ...choices, phones: { ...choices.phones, [r.line]: v.slice(0, 40) } });
                          }}
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {rows.length > shown && (
                <Button variant="ghost" className="h-11 w-full rounded-t-none border-t text-[15px]" onClick={() => setShown(rows.length)}>
                  {fill(t.common.showAll, { count: rows.length })}
                </Button>
              )}
            </>
          )}
        </section>
      )}

      {failed}
      <div className="sticky bottom-0 -mx-4 flex items-center justify-end border-t bg-background px-4 py-3 max-md:bottom-[calc(4rem+env(safe-area-inset-bottom))] md:mx-0 md:px-0">
        <Button className="h-12 px-6 text-base max-md:w-full" disabled={busy !== null || chosen.length === 0} onClick={save}>
          {busy !== null && <Loader2 className="size-4 animate-spin" />}
          {busy === "save" ? fill(ti.adding, progress) : fill(ti.add, { count: chosen.length })}
        </Button>
      </div>
    </fieldset>
  );
}

function Fixes({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className={CARD}>
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      <ul className="mt-3 grid gap-3">{children}</ul>
    </section>
  );
}

function Fix({ text, count, children }: { text: string; count: string; children: React.ReactNode }) {
  return (
    <li className="grid items-center gap-x-4 gap-y-1 md:grid-cols-2">
      <span className="min-w-0 text-[15px]">
        <bdi className="font-medium break-words">{text}</bdi> <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
      </span>
      {children}
    </li>
  );
}

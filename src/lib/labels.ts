import "server-only";
import { PDFDocument, rgb } from "pdf-lib";
import { getCourier } from "@/lib/courier";
import { COURIER_LABEL_PATH } from "@/lib/courier/types";

/*
 * Joins the couriers' label PDFs into one file, so the seller prints every parcel
 * in one go. Small labels (a quarter of A4 or less) go 4 per A4 page, the way the
 * courier prints them; full pages are kept as they are.
 */

const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 0;
const CONCURRENCY = 6;

export type LabelSource = { number: number; url: string };

/** Reads one label PDF. Relative URLs (the demo label) resolve against this app. */
async function fetchPdf(url: string, origin: string): Promise<Uint8Array> {
  let bytes: Uint8Array;
  if (url.startsWith(COURIER_LABEL_PATH)) {
    // Labels that need the courier's keys (EcoTrack, Noest): read them from the courier directly.
    const courier = await getCourier();
    if (!courier?.getLabel) throw new Error("courier has no label");
    bytes = await courier.getLabel(decodeURIComponent(url.slice(COURIER_LABEL_PATH.length)));
  } else {
    const full = new URL(url, origin);
    if (full.protocol !== "https:" && full.origin !== origin) throw new Error("bad label url");
    const res = await fetch(full, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    bytes = new Uint8Array(await res.arrayBuffer());
  }
  // "%PDF" at the start: anything else (a login page, an error page) is not a label.
  if (String.fromCharCode(...bytes.slice(0, 4)) !== "%PDF") throw new Error("not a PDF");
  return bytes;
}

/** Fetches every label (a few at a time). Returns the PDFs in order, and the order numbers that failed. */
async function fetchAll(sources: LabelSource[], origin: string) {
  const pdfs: (Uint8Array | null)[] = new Array(sources.length).fill(null);
  let next = 0;
  async function worker() {
    while (next < sources.length) {
      const i = next++;
      try {
        pdfs[i] = await fetchPdf(sources[i].url, origin);
      } catch {
        pdfs[i] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, sources.length) }, worker));
  const failed = sources.filter((_, i) => !pdfs[i]).map((s) => s.number);
  return { pdfs: pdfs.filter((p): p is Uint8Array => p !== null), failed };
}

function isSmall(w: number, h: number) {
  const [short, long] = w < h ? [w, h] : [h, w];
  return short <= A4.w / 2 + 2 && long <= A4.h / 2 + 2;
}

/** One PDF with every label, or the order numbers whose label could not be read. */
export async function mergeLabels(sources: LabelSource[], origin: string): Promise<{ pdf: Uint8Array } | { failed: number[] }> {
  const { pdfs, failed } = await fetchAll(sources, origin);
  if (failed.length > 0) return { failed };

  const out = await PDFDocument.create();
  let slot = 4; // 4 = no open grid page
  let grid = null as ReturnType<typeof out.addPage> | null;
  const cellW = A4.w / 2;
  const cellH = A4.h / 2;

  for (const bytes of pdfs) {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    for (const page of src.getPages()) {
      const { width, height } = page.getSize();
      if (!isSmall(width, height)) {
        const [copy] = await out.copyPages(src, [src.getPages().indexOf(page)]);
        out.addPage(copy);
        slot = 4; // a full page breaks the grid; the next small label starts a fresh sheet
        continue;
      }
      if (slot === 4) {
        grid = out.addPage([A4.w, A4.h]);
        // Dashed cut lines between the 4 labels.
        const cut = { thickness: 0.5, color: rgb(0.7, 0.7, 0.7), dashArray: [4, 4] };
        grid.drawLine({ start: { x: cellW, y: 0 }, end: { x: cellW, y: A4.h }, ...cut });
        grid.drawLine({ start: { x: 0, y: cellH }, end: { x: A4.w, y: cellH }, ...cut });
        slot = 0;
      }
      const embedded = await out.embedPage(page);
      const scale = Math.min((cellW - MARGIN * 2) / width, (cellH - MARGIN * 2) / height, 1);
      const col = slot % 2;
      const row = Math.floor(slot / 2);
      grid!.drawPage(embedded, {
        x: col * cellW + (cellW - width * scale) / 2,
        y: A4.h - (row + 1) * cellH + (cellH - height * scale) / 2,
        width: width * scale,
        height: height * scale,
      });
      slot++;
    }
  }
  return { pdf: await out.save() };
}

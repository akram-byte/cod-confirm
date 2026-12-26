"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { getLocale } from "@/i18n/server";
import { MAX_FILE, type SheetTab } from "@/lib/import/columns";
import { readFile } from "@/lib/import/file";
import { importSchema, previewImport, saveImport, type ImportInput, type Preview } from "@/lib/import/orders";

export async function readSheet(formData: FormData): Promise<{ ok: true; tabs: SheetTab[] } | { ok: false; error: "size" | "read" | "empty" }> {
  await requireOwner();
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "read" };
  if (file.size > MAX_FILE) return { ok: false, error: "size" };
  try {
    const tabs = await readFile(file.name, new Uint8Array(await file.arrayBuffer()));
    return tabs.some((t) => t.rows.length > 0) ? { ok: true, tabs: tabs.filter((t) => t.rows.length > 0) } : { ok: false, error: "empty" };
  } catch (e) {
    console.error("read order sheet failed", e);
    return { ok: false, error: "read" };
  }
}

export async function checkSheet(input: ImportInput): Promise<Preview | null> {
  await requireOwner();
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return null;
  try {
    return await previewImport(parsed.data, await getLocale());
  } catch (e) {
    console.error("check order sheet failed", e);
    return null;
  }
}

/** Saves some lines of the sheet; the page sends them in small groups. */
export async function saveLines(input: ImportInput, batch: string): Promise<{ ok: boolean }> {
  await requireOwner();
  const parsed = importSchema.safeParse(input);
  const file = z.string().regex(/^[\w-]{8,60}$/).safeParse(batch);
  if (!parsed.success || !file.success) return { ok: false };
  try {
    await saveImport(parsed.data, file.data);
    return { ok: true };
  } catch (e) {
    console.error("import orders failed", e);
    return { ok: false };
  } finally {
    revalidatePath("/", "layout");
  }
}

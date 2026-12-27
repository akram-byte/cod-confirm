"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";

type ErrorKey = "name" | "slug" | "slugTaken" | "price" | "cost" | "offers" | "options" | "upsell";
export type ProductErrors = Partial<Record<"name" | "slug" | "price" | "cost" | "offers" | "options" | "upsell", ErrorKey>>;
export type SaveProductState =
  | { ok: true; id: string; /** New sizes or colours on a product whose stock is followed: they start at 0. */ toCount: boolean }
  | { ok: false; errors?: ProductErrors; error?: "unknown" };

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_VARIANTS = 100;
const MAX_PHOTOS = 8;
const money = (key: "price" | "cost") => z.coerce.number({ message: key }).int(key).min(0, key).max(10_000_000, key);
/** Trimmed, without empty or repeated values. */
const names = z
  .array(z.string().trim().max(30))
  .max(30)
  .transform((list) => list.filter((v, i) => v && list.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i));

const schema = z.object({
  name: z.string().trim().min(2, "name").max(100, "name"),
  slug: z.string().trim().toLowerCase().max(60, "slug"),
  price: money("price").refine((n) => n > 0, "price"),
  cost: money("cost"),
  description: z.string().trim().max(1000),
  active: z.boolean(),
  sizes: names,
  colors: names,
  offers: z
    .array(z.object({ quantity: z.coerce.number().int().min(2).max(20), total: z.coerce.number().int().min(1).max(10_000_000) }))
    .max(5)
    .refine((list) => new Set(list.map((o) => o.quantity)).size === list.length),
  /** Second product offered on the order page, with its price there. */
  upsell: z.object({ productId: z.string().min(1).max(40), price: z.coerce.number().int().min(1).max(10_000_000) }).nullable(),
  /** Photos already saved, in order. The others are deleted. */
  photos: z.array(z.object({ id: z.string().max(40), color: z.string().max(30), position: z.number().int().min(0).max(50) })).max(MAX_PHOTOS),
});
export type ProductInput = z.input<typeof schema>;

function slugify(name: string) {
  const s = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");
  // Arabic-only names give nothing usable: use a short random slug.
  return s.length >= 3 ? s : `p-${randomBytes(3).toString("hex")}`;
}

export async function saveProduct(id: string | null, input: ProductInput): Promise<SaveProductState> {
  await requireOwner();
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const errors: ProductErrors = {};
    for (const i of parsed.error.issues) {
      const field = i.path[0];
      const k = (field === "sizes" || field === "colors" ? "options" : field) as keyof ProductErrors;
      errors[k] ??= k;
    }
    return { ok: false, errors };
  }
  const { sizes, colors, offers, photos, upsell, ...rest } = parsed.data;
  if (upsell && upsell.productId === id) return { ok: false, errors: { upsell: "upsell" } };
  const data = { ...rest, description: rest.description || null, upsellId: upsell?.productId ?? null, upsellPrice: upsell?.price ?? null };
  const typed = !!data.slug;
  if (!typed) data.slug = slugify(data.name);
  if (!SLUG_RE.test(data.slug)) return { ok: false, errors: { slug: "slug" } };

  // Every size in every colour; a product without either has one variant with both empty.
  const wanted = (sizes.length ? sizes : [""]).flatMap((size) => (colors.length ? colors : [""]).map((color) => ({ size, color })));
  if (wanted.length > MAX_VARIANTS) return { ok: false, errors: { options: "options" } };

  try {
    const taken = await db.product.findFirst({ where: { slug: data.slug, NOT: id ? { id } : undefined }, select: { id: true } });
    if (taken && typed) return { ok: false, errors: { slug: "slugTaken" } };
    // Same name as another product and no link typed: make the link different.
    if (taken) data.slug = `${data.slug}-${randomBytes(2).toString("hex")}`;

    const result = await db.$transaction(
      async (tx) => {
        const product = id
          ? await tx.product.update({ where: { id }, data, select: { id: true, trackStock: true } })
          : await tx.product.create({ data, select: { id: true, trackStock: true } });
        const productId = product.id;

        const have = await tx.productVariant.findMany({
          where: { productId },
          include: { _count: { select: { items: true, moves: true } } },
        });
        const key = (v: { size: string; color: string }) => JSON.stringify([v.size, v.color]);
        const byKey = new Map(have.map((v) => [key(v), v]));
        const added = wanted.map((v, position) => ({ ...v, position, productId })).filter((v) => !byKey.has(key(v)));
        if (added.length) await tx.productVariant.createMany({ data: added });
        for (const [position, w] of wanted.entries()) {
          const v = byKey.get(key(w));
          if (v && (v.position !== position || !v.active)) await tx.productVariant.update({ where: { id: v.id }, data: { position, active: true } });
        }
        const keep = new Set(wanted.map(key));
        const gone = have.filter((v) => !keep.has(key(v)));
        // Orders and stock history keep their size; one never used disappears.
        const used = (v: (typeof have)[number]) => v._count.items > 0 || v._count.moves > 0;
        await tx.productVariant.deleteMany({ where: { id: { in: gone.filter((v) => !used(v)).map((v) => v.id) } } });
        await tx.productVariant.updateMany({ where: { id: { in: gone.filter(used).map((v) => v.id) } }, data: { active: false } });

        await tx.productOffer.deleteMany({ where: { productId } });
        await tx.productOffer.createMany({ data: offers.map((o) => ({ ...o, productId })) });

        await tx.productPhoto.deleteMany({ where: { productId, id: { notIn: photos.map((p) => p.id) } } });
        for (const p of photos) await tx.productPhoto.updateMany({ where: { id: p.id, productId }, data: { color: p.color, position: p.position } });

        return { id: productId, toCount: product.trackStock && added.length > 0 };
      },
      { timeout: 20_000 },
    );
    revalidatePath("/", "layout");
    return { ok: true, ...result };
  } catch (e) {
    console.error("save product failed", e);
    return { ok: false, error: "unknown" };
  }
}

/** The real type, from the first bytes: only pictures a browser shows, never what the file claims. */
function imageType(b: Uint8Array) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** One photo, already resized in the browser (see src/lib/resize-photo.ts). */
export async function addPhoto(productId: string, formData: FormData): Promise<{ ok: true; id: string } | { ok: false }> {
  await requireOwner();
  const file = formData.get("photo");
  const small = formData.get("thumb");
  const color = String(formData.get("color") ?? "").slice(0, 30);
  const position = Math.min(50, Math.max(0, Number(formData.get("position")) || 0));
  if (!(file instanceof Blob) || !(small instanceof Blob) || file.size > 900_000 || small.size > 60_000) return { ok: false };
  try {
    const [data, thumb] = await Promise.all([file, small].map(async (b) => new Uint8Array(await b.arrayBuffer())));
    const type = imageType(data);
    if (!type || imageType(thumb) !== type) return { ok: false };
    if ((await db.productPhoto.count({ where: { productId } })) >= MAX_PHOTOS) return { ok: false };
    const photo = await db.productPhoto.create({ data: { productId, type, data, thumb, color, position }, select: { id: true } });
    revalidatePath("/", "layout");
    return { ok: true, id: photo.id };
  } catch (e) {
    console.error("save photo failed", e);
    return { ok: false };
  }
}

export async function setProductActive(id: string, active: boolean) {
  await requireOwner();
  try {
    await db.product.update({ where: { id }, data: { active } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    console.error("toggle product failed", e);
    return { ok: false };
  }
}

/** Only products without orders can be deleted (order history must stay intact). */
export async function deleteProduct(id: string): Promise<{ ok: boolean; error?: "hasOrders" | "unknown" }> {
  await requireOwner();
  try {
    if ((await db.orderItem.count({ where: { productId: id } })) > 0) return { ok: false, error: "hasOrders" };
    await db.product.delete({ where: { id } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    console.error("delete product failed", e);
    return { ok: false, error: "unknown" };
  }
}

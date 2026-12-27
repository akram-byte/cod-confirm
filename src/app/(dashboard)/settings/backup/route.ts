import ExcelJS from "exceljs";
import { isOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { getCommune, getWilaya } from "@/lib/algeria";
import { getDictionary, getLocale } from "@/i18n/server";

type Column = { header: string; width?: number; numFmt?: string };

const MONEY = { numFmt: "#,##0" };
const DATE = { width: 17, numFmt: "dd/mm/yyyy hh:mm" };

/** Excel dates have no time zone: moved to Algiers time (UTC+1 all year) so the cell shows the local hour. */
const local = (d: Date | null) => (d ? new Date(d.getTime() + 60 * 60 * 1000) : null);

/** GET /settings/backup: every order, customer and product in one Excel file. */
export async function GET() {
  if (!(await isOwner())) return new Response("Unauthorized", { status: 401 });

  const [t, locale, orders, customers, products] = await Promise.all([
    getDictionary(),
    getLocale(),
    db.order.findMany({
      orderBy: { number: "asc" },
      select: {
        number: true, createdAt: true, status: true, customerId: true, customerName: true, phone: true,
        wilayaCode: true, communeId: true, communeName: true, address: true, deliveryType: true, stopDeskName: true,
        subtotal: true, deliveryFee: true, total: true, returnCost: true, source: true, campaign: true, adName: true,
        courier: true, trackingNumber: true, confirmedAt: true, shippedAt: true, deliveredAt: true, returnedAt: true,
        cancelledAt: true, cancelReason: true, note: true,
        items: { select: { productName: true, quantity: true, unitCost: true }, orderBy: { id: "asc" } },
      },
    }),
    db.customer.findMany({
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, phone: true, blacklisted: true, blacklistReason: true, note: true, createdAt: true },
    }),
    db.product.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        name: true, slug: true, description: true, price: true, cost: true, active: true, trackStock: true,
        variants: { select: { size: true, color: true, active: true, stock: true }, orderBy: { position: "asc" } },
        offers: { select: { quantity: true, total: true }, orderBy: { quantity: "asc" } },
      },
    }),
  ]);
  const c = t.backup.columns;
  const x = t.exportColumns;
  const yesNo = (v: boolean) => (v ? t.backup.yes : t.backup.no);

  const wb = new ExcelJS.Workbook();
  const addSheet = (name: string, columns: Column[], rows: ExcelJS.CellValue[][]) => {
    const ws = wb.addWorksheet(name, { views: [{ rightToLeft: locale === "ar", state: "frozen", ySplit: 1 }] });
    ws.columns = columns.map(({ header, width = 14, numFmt }) => ({ header, width, style: numFmt ? { numFmt } : {} }));
    ws.getRow(1).font = { bold: true };
    ws.addRows(rows);
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  };

  addSheet(
    t.backup.orders,
    [
      { header: x.number },
      { header: x.date, ...DATE },
      { header: c.status },
      { header: x.name, width: 22 },
      { header: x.phone },
      { header: x.wilayaCode },
      { header: x.wilaya, width: 16 },
      { header: x.commune, width: 18 },
      { header: x.address, width: 30 },
      { header: x.deliveryType, width: 22 },
      { header: c.desk, width: 22 },
      { header: x.products, width: 36 },
      { header: x.quantity },
      { header: c.subtotal, ...MONEY },
      { header: c.deliveryFee, ...MONEY },
      { header: x.total, ...MONEY },
      { header: c.cost, ...MONEY },
      { header: c.returnCost, ...MONEY },
      { header: c.source },
      { header: c.campaign, width: 20 },
      { header: c.ad, width: 20 },
      { header: c.courier },
      { header: x.tracking, width: 20 },
      { header: c.confirmedAt, ...DATE },
      { header: c.shippedAt, ...DATE },
      { header: c.deliveredAt, ...DATE },
      { header: c.returnedAt, ...DATE },
      { header: c.cancelledAt, ...DATE },
      { header: c.cancelReason, width: 22 },
      { header: x.note, width: 30 },
    ],
    orders.map((o) => {
      const w = getWilaya(o.wilayaCode);
      const commune = getCommune(o.wilayaCode, o.communeId);
      return [
        o.number,
        local(o.createdAt),
        t.status[o.status],
        o.customerName,
        o.phone,
        o.wilayaCode,
        w ? (locale === "ar" ? w.nameAr : w.nameFr) : "",
        commune ? (locale === "ar" ? commune.nameAr : commune.nameFr) : o.communeName,
        o.address,
        t.deliveryType[o.deliveryType],
        o.stopDeskName,
        o.items.map((i) => (i.quantity > 1 ? `${i.productName} ×${i.quantity}` : i.productName)).join(" + "),
        o.items.reduce((n, i) => n + i.quantity, 0),
        o.subtotal,
        o.deliveryFee,
        o.total,
        o.items.reduce((n, i) => n + i.quantity * i.unitCost, 0),
        o.returnCost,
        t.source[o.source],
        o.campaign,
        o.adName,
        o.courier,
        o.trackingNumber,
        local(o.confirmedAt),
        local(o.shippedAt),
        local(o.deliveredAt),
        local(o.returnedAt),
        local(o.cancelledAt),
        o.cancelReason && t.cancelReason[o.cancelReason],
        o.note,
      ];
    }),
  );

  const counts = new Map<string, { all: number; delivered: number; returned: number; cancelled: number }>();
  for (const o of orders) {
    const n = counts.get(o.customerId) ?? { all: 0, delivered: 0, returned: 0, cancelled: 0 };
    n.all++;
    if (o.status === "DELIVERED") n.delivered++;
    if (o.status === "RETURNED") n.returned++;
    if (o.status === "CANCELLED") n.cancelled++;
    counts.set(o.customerId, n);
  }
  addSheet(
    t.backup.customers,
    [
      { header: x.name, width: 22 },
      { header: x.phone },
      { header: c.orders },
      { header: t.status.DELIVERED },
      { header: t.status.RETURNED },
      { header: t.status.CANCELLED },
      { header: c.blacklisted },
      { header: c.blacklistReason, width: 28 },
      { header: x.note, width: 30 },
      { header: c.since, ...DATE },
    ],
    customers.map((p) => {
      const n = counts.get(p.id);
      return [
        p.name, p.phone, n?.all ?? 0, n?.delivered ?? 0, n?.returned ?? 0, n?.cancelled ?? 0,
        yesNo(p.blacklisted), p.blacklistReason, p.note, local(p.createdAt),
      ];
    }),
  );

  // One line per size / colour. Stock stays empty for a product the seller never counted.
  addSheet(
    t.backup.products,
    [
      { header: x.name, width: 28 },
      { header: c.size },
      { header: c.color },
      { header: c.price, ...MONEY },
      { header: c.cost, ...MONEY },
      { header: c.stock },
      { header: c.forSale },
      { header: c.offers, width: 24 },
      { header: c.link, width: 28 },
      { header: c.description, width: 50 },
    ],
    products.flatMap((p) =>
      (p.variants.length > 0 ? p.variants : [{ size: "", color: "", active: true, stock: null }]).map((v) => [
        p.name, v.size, v.color, p.price, p.cost, p.trackStock ? v.stock : null, yesNo(p.active && v.active),
        p.offers.map((o) => `${o.quantity} = ${o.total}`).join(" + "), `/order/${p.slug}`, p.description,
      ]),
    ),
  );

  const file = new Uint8Array(await wb.xlsx.writeBuffer());
  const day = local(new Date())!.toISOString().slice(0, 10);
  // Sent as a stream: Vercel refuses a plain answer over 4.5 MB, about 30 000 orders.
  return new Response(new Blob([file]).stream(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="confirmi-backup-${day}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}

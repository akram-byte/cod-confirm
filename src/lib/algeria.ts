import data from "@/data/algeria.json";

// 69 wilayas / 1541 communes — Journal Officiel N° 25 (5 April 2026), Law 26-06.
// Source dataset: github.com/islam-re/Algeria-wilayas (MIT).

export type Commune = { id: number; nameAr: string; nameFr: string };
export type Wilaya = { code: number; nameAr: string; nameFr: string; communes: Commune[] };

export const WILAYAS = data as Wilaya[];

export function getWilaya(code: number): Wilaya | undefined {
  return WILAYAS.find((w) => w.code === code);
}

export function getCommune(wilayaCode: number, communeId: number): Commune | undefined {
  return getWilaya(wilayaCode)?.communes.find((c) => c.id === communeId);
}

/**
 * The 11 wilayas of 2026 (Law 26-06) and the wilaya each was split from, for couriers that
 * still use the 58-wilaya list and give us no commune list to match against (Noest).
 */
export const OLD_WILAYA: Record<number, number> = {
  59: 3, // Aflou ← Laghouat
  60: 5, // Barika ← Batna
  61: 7, // El Kantara ← Biskra
  62: 12, // Bir El Ater ← Tébessa
  63: 13, // El Aricha ← Tlemcen
  64: 14, // Ksar Chellala ← Tiaret
  65: 17, // Ain Oussara ← Djelfa
  66: 17, // Messaad ← Djelfa
  67: 26, // Ksar El Boukhari ← Médéa
  68: 28, // Bou Saada ← M'Sila
  69: 32, // El Abiodh Sidi Cheikh ← El Bayadh
};

/** Wilaya code on the 58-wilaya list. */
export function oldWilayaCode(code: number) {
  return OLD_WILAYA[code] ?? code;
}

export function wilayaLabel(w: Pick<Wilaya, "code" | "nameAr" | "nameFr">, locale: "ar" | "fr") {
  const code = String(w.code).padStart(2, "0");
  return `${code} - ${locale === "ar" ? w.nameAr : w.nameFr}`;
}

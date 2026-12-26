// Couriers the seller can connect in Settings and the keys each one needs.
// Shared by the Settings form (browser) and the server, so no secrets here.

/**
 * Couriers that run on EcoTrack: same adapter, own address. The seller only pastes the token.
 * Every address answered the EcoTrack API in December 2026. A courier that is not here connects
 * through "ecotrack" (the seller types its name and address).
 */
export const ECOTRACK_COMPANIES = {
  dhd: { label: "DHD", url: "https://platform.dhd-dz.com" },
  anderson: { label: "Anderson", url: "https://anderson-ecommerce.ecotrack.dz" },
  worldexpress: { label: "World Express", url: "https://world-express.ecotrack.dz" },
  golivri: { label: "Golivri", url: "https://golivri.ecotrack.dz" },
  negmar: { label: "Negmar Express", url: "https://negmar.ecotrack.dz" },
  rocket: { label: "Rocket Delivery", url: "https://rocket.ecotrack.dz" },
  speeddelivery: { label: "Speed Delivery", url: "https://speeddelivery.ecotrack.dz" },
  areex: { label: "Areex", url: "https://areex.ecotrack.dz" },
  hr48: { label: "48 HR", url: "https://48hr.ecotrack.dz" },
  salva: { label: "Salva Delivery", url: "https://salvadelivery.ecotrack.dz" },
  rblivraison: { label: "RB Livraison", url: "https://rblivraison.ecotrack.dz" },
  msmgo: { label: "MSM Go", url: "https://msmgo.ecotrack.dz" },
  coyote: { label: "Coyote Express", url: "https://coyoteexpressdz.ecotrack.dz" },
  rex: { label: "Rex Livraison", url: "https://rex.ecotrack.dz" },
} as const;
export type EcotrackCompany = keyof typeof ECOTRACK_COMPANIES;

export function isEcotrackCompany(name: string): name is EcotrackCompany {
  return Object.hasOwn(ECOTRACK_COMPANIES, name);
}

export type CourierId = "yalidine" | "zrexpress" | "noest" | "guepex" | EcotrackCompany | "ecotrack" | "demo";

/** Couriers with a logo in public/couriers/<id>.png: Settings shows these first. */
export const COURIER_LOGOS: readonly CourierId[] = ["yalidine", "zrexpress", "noest", "dhd", "golivri", "rex", "ecotrack"];

/** Every courier that can be connected, in the order Settings shows them. */
export const COURIER_IDS: CourierId[] = [
  ...new Set<CourierId>([...COURIER_LOGOS, "guepex", ...(Object.keys(ECOTRACK_COMPANIES) as EcotrackCompany[]), "demo"]),
];

export function isCourierId(name: string): name is CourierId {
  return (COURIER_IDS as string[]).includes(name);
}

/** Where the seller finds the keys (the courier's own site), when we know the address. */
export function courierSite(id: CourierId): string | null {
  if (id === "yalidine") return "https://yalidine.app";
  if (id === "guepex") return "https://guepex.app";
  if (id === "noest") return "https://app.noest-dz.com";
  return isEcotrackCompany(id) ? ECOTRACK_COMPANIES[id].url : null;
}

export type CourierField = {
  id: "apiId" | "apiToken" | "apiKey" | "tenantId" | "name" | "url" | "token" | "userGuid";
  secret: boolean; // never sent back to the browser once saved
  placeholder: string;
  pattern: RegExp;
};

const TOKEN: CourierField = { id: "token", secret: true, placeholder: "•••", pattern: /^\S{10,500}$/ };

export function courierFields(id: CourierId): CourierField[] {
  switch (id) {
    case "yalidine":
    case "guepex": // same platform as Yalidine
      return [
        { id: "apiId", secret: true, placeholder: "12345678901234567890", pattern: /^[A-Za-z0-9_-]{6,200}$/ },
        { id: "apiToken", secret: true, placeholder: "•••", pattern: /^[A-Za-z0-9_.-]{10,500}$/ },
      ];
    case "zrexpress":
      return [
        { id: "apiKey", secret: true, placeholder: "•••", pattern: /^\S{10,500}$/ },
        { id: "tenantId", secret: false, placeholder: "00000000-0000-0000-0000-000000000000", pattern: /^[A-Za-z0-9-]{6,100}$/ },
      ];
    case "noest":
      return [
        { id: "apiToken", secret: true, placeholder: "•••", pattern: /^\S{10,500}$/ },
        { id: "userGuid", secret: false, placeholder: "ABCD1234", pattern: /^[A-Za-z0-9-]{4,100}$/ },
      ];
    case "ecotrack":
      return [
        { id: "name", secret: false, placeholder: "Express DZ", pattern: /^.{2,40}$/ },
        { id: "url", secret: false, placeholder: "https://societe.ecotrack.dz", pattern: /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/?$/i },
        TOKEN,
      ];
    case "demo":
      return [];
    default:
      return [TOKEN];
  }
}

/** Couriers that need the wilaya the seller ships from (Yalidine and Guepex send it with every parcel). */
export function needsFromWilaya(id: CourierId) {
  return id === "yalidine" || id === "guepex";
}

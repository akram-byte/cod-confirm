// Couriers the seller can pick in Settings and the keys each one needs.
// Shared by the Settings form (browser) and the server, so no secrets here.

export const COURIER_CHOICES = ["none", "yalidine", "zrexpress", "ecotrack", "noest", "demo"] as const;
export type CourierChoice = (typeof COURIER_CHOICES)[number];

export type CourierField = {
  id: string;
  secret: boolean; // never sent back to the browser once saved
  placeholder: string;
  pattern: RegExp;
};

export const COURIER_FIELDS: Record<CourierChoice, CourierField[]> = {
  none: [],
  demo: [],
  yalidine: [
    { id: "apiId", secret: true, placeholder: "12345678901234567890", pattern: /^[A-Za-z0-9_-]{6,200}$/ },
    { id: "apiToken", secret: true, placeholder: "•••", pattern: /^[A-Za-z0-9_.-]{10,500}$/ },
  ],
  zrexpress: [
    { id: "apiKey", secret: true, placeholder: "•••", pattern: /^\S{10,500}$/ },
    { id: "tenantId", secret: false, placeholder: "00000000-0000-0000-0000-000000000000", pattern: /^[A-Za-z0-9-]{6,100}$/ },
  ],
  ecotrack: [
    { id: "name", secret: false, placeholder: "DHD", pattern: /^.{2,40}$/ },
    { id: "url", secret: false, placeholder: "https://dhd.ecotrack.dz", pattern: /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/?$/i },
    { id: "token", secret: true, placeholder: "•••", pattern: /^\S{10,500}$/ },
  ],
  noest: [
    { id: "apiToken", secret: true, placeholder: "•••", pattern: /^\S{10,500}$/ },
    { id: "userGuid", secret: false, placeholder: "ABCD1234", pattern: /^[A-Za-z0-9-]{4,100}$/ },
  ],
};

/** Couriers that need the wilaya the seller ships from (Yalidine sends it with every parcel). */
export const NEEDS_FROM_WILAYA: CourierChoice[] = ["yalidine"];

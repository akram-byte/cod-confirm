import { getDictionary, getLocale } from "@/i18n/server";
import { dirOf } from "@/i18n/config";

/**
 * Lets the seller install the dashboard on a phone like an app. A route, not Next's
 * manifest file: that one is linked from every page, and customers on the public order
 * form must not be offered to install it. Linked from the dashboard and login only.
 */
export async function GET() {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  return Response.json(
    {
      id: "/",
      name: t.app.name,
      short_name: t.app.name,
      description: t.app.tagline,
      lang: locale,
      dir: dirOf(locale),
      start_url: "/",
      display: "standalone",
      background_color: "#f5f8f6",
      theme_color: "#f5f8f6",
      icons: [
        { src: "/brand/app-192.png", sizes: "192x192", type: "image/png" },
        { src: "/brand/app-512.png", sizes: "512x512", type: "image/png" },
        { src: "/brand/app-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}

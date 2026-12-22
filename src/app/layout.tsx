import type { Metadata, Viewport } from "next";
import { Geist, IBM_Plex_Sans_Arabic } from "next/font/google";
import { Providers } from "@/components/providers";
import { getDictionary, getLocale } from "@/i18n/server";
import { dirOf } from "@/i18n/config";
import "./globals.css";

// Geist sets Latin text and every figure (tabular digits); Arabic letters fall through to
// IBM Plex Sans Arabic, whose plain upright shapes match it. One face per script.
const latin = Geist({
  variable: "--font-latin",
  subsets: ["latin"],
  display: "swap",
});
const arabic = IBM_Plex_Sans_Arabic({
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  subsets: ["arabic"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: { default: t.app.name, template: `%s · ${t.app.name}` }, description: t.app.tagline };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1524" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  const t = await getDictionary();
  // next/font appends a metric fallback (Arial) that claims every script, so Arabic letters
  // would stop there and never reach the Arabic face. Keep only the family's own name.
  const latinOnly = { "--font-latin": latin.style.fontFamily.split(",")[0] } as React.CSSProperties;
  return (
    <html lang={locale} dir={dirOf(locale)} style={latinOnly} className={`${latin.variable} ${arabic.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full">
        <Providers locale={locale} t={t}>
          {children}
        </Providers>
      </body>
    </html>
  );
}

"use client";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";

/** Any page that fails to load, for example when the database can't be reached. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const { t } = useI18n();
  return (
    <main className="flex min-h-svh items-center justify-center px-4">
      <div className="max-w-sm">
        <h1 className="text-xl font-semibold">{t.errorPage.title}</h1>
        <p className="mt-1.5 text-[15px] text-muted-foreground">{t.errorPage.text}</p>
        <Button className="mt-5 h-11 px-5 text-base" onClick={() => retry()}>
          {t.errorPage.retry}
        </Button>
      </div>
    </main>
  );
}

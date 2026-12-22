import { Smartphone } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDictionary } from "@/i18n/server";

/** How to put the dashboard on the phone's home screen (see src/app/manifest.webmanifest). */
export async function InstallSection() {
  const { install } = await getDictionary();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Smartphone className="size-4" />
          {install.title}
        </CardTitle>
        <CardDescription>{install.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="font-medium">Android (Chrome)</dt>
            <dd className="mt-0.5 text-muted-foreground">{install.android}</dd>
          </div>
          <div>
            <dt className="font-medium">iPhone (Safari)</dt>
            <dd className="mt-0.5 text-muted-foreground">{install.iphone}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

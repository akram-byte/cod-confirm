import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDictionary } from "@/i18n/server";
import { db } from "@/lib/db";

/** One Excel file with everything the seller would miss (see backup/route.ts). */
export async function BackupSection() {
  const [{ backup }, orders, customers, products] = await Promise.all([getDictionary(), db.order.count(), db.customer.count(), db.product.count()]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{backup.title}</CardTitle>
        <CardDescription>{backup.text}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          {[
            [backup.orders, orders],
            [backup.customers, customers],
            [backup.products, products],
          ].map(([label, n]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
        <a href="/settings/backup" className={buttonVariants()}>
          <Download />
          {backup.download}
        </a>
        <p className="text-sm text-muted-foreground">{backup.notIncluded}</p>
        <p className="text-sm text-muted-foreground">{backup.keepSafe}</p>
      </CardContent>
    </Card>
  );
}

"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton({ label }: { label: string }) {
  return (
    <Button onClick={() => window.print()}>
      <Printer className="size-4" />
      {label}
    </Button>
  );
}

/** On a phone the A4 sheets (210 mm ≈ 794 px) are wider than the screen: shrink them to fit. Print stays real size. */
export function FitSheets() {
  useEffect(() => {
    const SHEET_PX = 794;
    const fit = () => {
      const zoom = Math.min(1, (document.documentElement.clientWidth - 16) / SHEET_PX);
      document.documentElement.style.setProperty("--sheet-zoom", String(zoom));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return null;
}

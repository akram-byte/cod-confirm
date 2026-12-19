import { MapPinOff, Smartphone, Zap } from "lucide-react";
import { fill } from "@/i18n/config";

type Labels = { fastFill: string; fastFillHint: string; sharedDevice: string; sharedDeviceHint: string; addressCheck: string; addressCheckHint: string };

const PILL =
  "inline-flex h-6 items-center gap-1 rounded-full bg-[var(--pill-warning-bg)] px-2.5 text-xs font-medium text-[var(--pill-warning-ink)]";

/** Warnings for the call: form sent too fast, one browser for many phones, store address not matched. */
export function FakeSignalTags({
  fastFill,
  sharedDevice,
  fillSeconds,
  addressCheck = false,
  labels,
}: {
  fastFill: boolean;
  sharedDevice: boolean;
  fillSeconds: number | null;
  addressCheck?: boolean;
  labels: Labels;
}) {
  return (
    <>
      {addressCheck && (
        <span className={PILL} title={labels.addressCheckHint}>
          <MapPinOff className="size-3" />
          {labels.addressCheck}
        </span>
      )}
      {fastFill && (
        <span className={PILL} title={fill(labels.fastFillHint, { seconds: fillSeconds ?? 0 })}>
          <Zap className="size-3" />
          {labels.fastFill}
        </span>
      )}
      {sharedDevice && (
        <span className={PILL} title={labels.sharedDeviceHint}>
          <Smartphone className="size-3" />
          {labels.sharedDevice}
        </span>
      )}
    </>
  );
}

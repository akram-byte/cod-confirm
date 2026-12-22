import { ListSkeleton } from "@/components/list-skeleton";

// Shown at once while a page loads.
export default function Loading() {
  return <ListSkeleton rows={7} />;
}

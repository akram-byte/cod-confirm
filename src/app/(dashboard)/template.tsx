// Re-mounts on every screen change (not on filter changes): a 200ms fade with a 4px rise,
// so the click is felt to land. Turned off by "reduce motion".
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return <div className="screen-in has-data-board:md:flex has-data-board:md:min-h-0 has-data-board:md:flex-1 has-data-board:md:flex-col">{children}</div>;
}

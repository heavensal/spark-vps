export function SiteHeader() {
  return (
    <header className="flex items-center justify-between border-b border-line pb-6">
      <span className="text-xl font-semibold tracking-widest">
        SPARK<span className="text-spark">.</span>
      </span>
      <span className="rounded-full border border-line px-3 py-1 text-sm text-muted">
        En développement
      </span>
    </header>
  );
}
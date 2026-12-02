export function Topbar() {
  return (
    <header className="flex h-16 items-center justify-between border-b border-outline-variant/50 bg-surface-container-lowest px-4 sm:px-8">
      <p className="text-sm text-secondary">Jobs / Candidate Workspace</p>
      <a className="text-sm font-semibold hover:underline" href="/">
        Back to home
      </a>
    </header>
  );
}

const menuItems = [
  'Dashboard',
  'Jobs',
  'My Applications',
  'Interviews',
  'Messages',
  'Profile',
];

export function Sidebar() {
  return (
    <aside className="hidden min-h-screen w-64 shrink-0 flex-col border-r border-outline-variant/50 bg-surface-container-lowest lg:flex">
      <div className="flex h-16 items-center gap-3 border-b border-outline-variant/30 px-5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-container font-extrabold">
          H
        </span>
        <span className="font-bold">KhdimaLink</span>
      </div>

      <div className="px-6 py-5">
        <p className="text-xs font-bold uppercase tracking-wider text-secondary">
          Main menu
        </p>
        <nav aria-label="Candidate menu">
          <ul className="mt-4 space-y-2">
            {menuItems.map((item) => (
              <li
                key={item}
                className={item === 'Jobs'
                  ? 'rounded-xl bg-tertiary-container px-3 py-2 text-sm font-semibold text-on-tertiary-fixed'
                  : 'rounded-xl px-3 py-2 text-sm text-secondary hover:bg-surface-container'}
              >
                {item}
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <a
        href="/sign-in"
        className="mt-auto flex items-center gap-3 border-t border-outline-variant/30 px-6 py-5 text-sm font-semibold text-error transition hover:bg-error-container/40"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-5 w-5 fill-none stroke-current"
          strokeWidth="2"
        >
          <path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4" />
          <path d="m15 16 4-4-4-4" />
          <path d="M9 12h10" />
        </svg>
        Log out
      </a>
    </aside>
  );
}

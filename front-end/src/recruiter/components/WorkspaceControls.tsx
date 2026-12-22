import type { ReactNode } from 'react';

export const primaryAction = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-container px-5 py-2 text-sm font-bold text-on-surface transition-colors hover:bg-primary-fixed-dim disabled:opacity-50';
export const secondaryAction = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-outline-variant/40 bg-white px-4 py-2 text-sm font-semibold text-secondary transition-colors hover:bg-surface-container-low disabled:opacity-50';
export const workspaceCard = 'rounded-2xl border border-outline-variant/30 bg-white shadow-sm';
export const fieldStyle = 'min-h-11 w-full rounded-xl border border-outline-variant/35 bg-surface px-4 py-2.5 text-sm font-normal text-on-surface focus:outline-none focus:ring-2 focus:ring-primary';

export function CompanyField({ label, children, full = false }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <label className={`grid gap-1.5 text-sm font-semibold ${full ? 'sm:col-span-2' : ''}`}>
      {label}
      {children}
    </label>
  );
}

export function WorkspaceError({ children }: { children: ReactNode }) {
  return children ? <p role="alert" className="text-sm font-semibold text-error">{children}</p> : null;
}

export function CompanyInitials({ name, className }: { name: string; className: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center text-sm font-bold ${className}`}>{initials}</span>;
}

import type { ReactNode } from 'react';

type SocialButtonProps = {
  children: ReactNode;
};

export function SocialButton({ children }: SocialButtonProps) {
  return (
    <button
      type="button"
      className="flex w-full items-center justify-center gap-2 rounded-xl border border-outline-variant/50 bg-white px-4 py-3 text-sm font-semibold text-on-surface shadow-sm transition-colors hover:bg-surface-container-low"
    >
      {children}
    </button>
  );
}
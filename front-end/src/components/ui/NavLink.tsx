
import type { ReactNode } from 'react';

type NavLinkProps = {
  children: ReactNode;
  href: string;
  active?: boolean;
  className?: string;
};

export function NavLink({
  children,
  href,
  active = false,
  className = ''
}: NavLinkProps) {

  // Default text style
  let textStyle = 'font-label-lg text-label-lg text-on-surface-variant hover:text-on-surface transition-colors';

  // Change style if the link is active
  if (active === true) {
    textStyle = 'font-bold text-on-surface';
  }

  return (
    <a
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`group relative py-1 overflow-hidden ${textStyle} ${className}`}
    >
      {/* Link text */}
      {children}

      {/* Line that appears on hover */}
      <span className="absolute left-0 bottom-0 w-full h-[3px] rounded-full bg-[#ECE89D] translate-y-full opacity-0 transition-all duration-300 ease-out group-hover:translate-y-0 group-hover:opacity-100" />

    </a>
  );
}

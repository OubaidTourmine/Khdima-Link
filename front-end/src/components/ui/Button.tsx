import type { ReactNode } from 'react';

type ButtonProps = {
  children: ReactNode;
  href: string;
  className?: string;
};

export function Button({
  children,
  href,
  className = '',
}: ButtonProps) {
  return (
      <a href={href}
        className={`inline-flex items-center justify-center transition-all duration-200  ${className}`}
      >
          {children}
      </a>
  );
}

import type { ReactNode } from 'react';
import { SectionEyebrow } from './SectionEyebrow';

type SectionHeaderProps = {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
};

export function SectionHeader({
  eyebrow,
  title,
  description,
  action
}: SectionHeaderProps) {

  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">

      {/* Section text */}
      <div className="flex flex-col gap-space-xs max-w-2xl">

        {/* Small text above title */}
        <SectionEyebrow>
          {eyebrow}
        </SectionEyebrow>

        {/* Main title */}
        <h2 className="font-headline-lg text-headline-md lg:text-headline-lg font-bold text-on-surface tracking-tight">
          {title}
        </h2>

        {/* Description */}
        <p className="font-body-lg text-body-lg text-secondary">
          {description}
        </p>

      </div>

      {/* Optional button or other element */}
      {action}

    </div>
  );
}

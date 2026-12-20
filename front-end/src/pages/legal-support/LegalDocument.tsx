import { useEffect, type ReactNode } from 'react';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { Logo } from '../../components/ui/Logo';
import { SectionEyebrow } from '../../components/ui/SectionEyebrow';

type LegalSectionProps = {
  number: number;
  title: string;
  children: ReactNode;
};

export function LegalSection({ number, title, children }: LegalSectionProps) {
  return (
    <section
      id={`sec-${number}`}
      className="scroll-mt-24 space-y-3 border-t border-outline-variant/20 pt-2 first:border-0 first:pt-0"
    >
      <h2 className="text-xl sm:text-[22px] font-bold text-[#10131A] tracking-tight">
        {number}. {title}
      </h2>
      {children}
    </section>
  );
}

type LegalDocumentProps = {
  eyebrow?: string;
  compact?: boolean;
  title: string;
  description: string;
  children: ReactNode;
};

export function PolicyDocument({
  title, description, links, children,
}: Pick<LegalDocumentProps, 'title' | 'description' | 'children'> & {
  links: { href: string; label: string }[];
}) {
  return (
    <LegalDocument compact eyebrow="KhdimaLink · Legal" title={title} description={description}>
      <div className="space-y-9 [&_a]:font-semibold [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-on-surface">
        <div className="space-y-3">
          <p className="text-sm text-secondary">Last updated <time dateTime="2026-12-20">20 December 2026</time></p>
          <nav aria-label="Quick links" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {links.map(({ href, label }) => <a key={href} href={href}>{label}</a>)}
          </nav>
        </div>
        {children}
      </div>
    </LegalDocument>
  );
}

export function LegalDocument({
  eyebrow = 'Legal Document',
  compact = false,
  title,
  description,
  children,
}: LegalDocumentProps) {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${title} — KhdimaLink`;
    // The section only exists after React mounts the document.
    const sectionId = window.location.hash.slice(1);
    if (sectionId) document.getElementById(sectionId)?.scrollIntoView();
    return () => {
      document.title = previousTitle;
    };
  }, [title]);

  return (
    <div className="min-h-screen bg-surface font-body-md text-body-md text-[#10131A] antialiased selection:bg-primary-container">
      <header className="sticky top-0 z-50 bg-surface-container-lowest/95 backdrop-blur-md border-b border-outline-variant/30 shadow-[0_1px_8px_rgba(16,19,26,0.04)]">
        <div className="px-gutter-mobile sm:px-gutter md:px-14 h-20 flex items-center justify-between gap-4">
          <Logo compactOnMobile />
          <Button
            href="/"
            className="gap-2 px-4 py-2 rounded-lg border border-outline-variant/40 bg-surface-container-lowest hover:bg-surface-container-low font-label-md text-sm font-semibold"
          >
            <span aria-hidden="true"><Icon name="arrow_back" className="text-[18px]" /></span>
            Back to Home
          </Button>
        </div>
      </header>

      <main className={`px-gutter-mobile sm:px-gutter md:px-14 py-10 sm:py-14 ${compact ? 'mx-auto max-w-4xl' : ''}`}>
        <div className="max-w-3xl space-y-3 mb-8 sm:mb-14">
          <SectionEyebrow>{eyebrow}</SectionEyebrow>
          <h1 className="text-[34px] sm:text-[44px] font-extrabold tracking-tight leading-tight">
            {title}
          </h1>
          <p className="text-base sm:text-lg text-[#606A7B] leading-relaxed">
            {description}
          </p>
        </div>

        <article className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-6 sm:p-10 shadow-[0_1px_3px_rgba(16,19,26,0.04)] text-[#292D3E] leading-relaxed">
          {children}
        </article>
      </main>
    </div>
  );
}

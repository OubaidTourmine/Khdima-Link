import { Icon } from '../ui/Icon';
import { Logo } from '../ui/Logo';

type AuthVisualProps = {
  description: string;
  title?: string;
  imageSrc?: string;
  compact?: boolean;
  badge?: string;
  desktopOnly?: boolean;
};

export function AuthVisual({
  description,
  title = 'Your next opportunity starts here.',
  imageSrc = '/signup-visual.png',
  compact = false,
  badge = 'Active Hiring Ecosystem',
  desktopOnly = false,
}: AuthVisualProps) {
  return (
    <section className={`relative w-full flex-col justify-between overflow-hidden rounded-2xl bg-[#10131A] text-white lg:w-1/2 ${desktopOnly ? 'hidden lg:flex lg:min-h-[calc(100svh-2rem)] lg:rounded-3xl lg:shadow-2xl' : 'flex'} ${compact ? 'min-h-[260px] p-5 sm:p-8 lg:min-h-[420px] lg:p-12' : 'min-h-[420px] p-8 sm:p-12'}`}>
      <img
        src={imageSrc}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
      />

      <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-[#10131A]/90 via-[#10131A]/20 to-[#10131A]/70" />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        <a
          href="/"
          className="inline-flex items-center gap-2 text-sm text-gray-300 transition-colors hover:text-white"
        >
          <Icon name="arrow_back" className="text-[18px]" />
          Back to Home
        </a>

        <Logo light badgeTone="primary" />
      </div>

      <div className={`relative z-10 max-w-lg ${compact ? 'mt-6 lg:mt-8 lg:mb-9' : 'mt-8 mb-9'}`}>
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#ECE89D]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#ECE89D]" />
          {badge}
        </div>

        <h2 className={`mb-3 font-extrabold leading-tight tracking-tight ${compact ? 'text-2xl lg:text-4xl' : 'text-3xl sm:text-4xl'}`}>
          {title}
        </h2>

        <p className={`leading-relaxed text-[#d6d9ef]/85 ${compact ? 'text-sm lg:text-lg' : 'text-base sm:text-lg'}`}>
          {description}
        </p>
      </div>
    </section>
  );
}

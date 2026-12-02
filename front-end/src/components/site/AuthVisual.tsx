import { Icon } from '../ui/Icon';
import { Logo } from '../ui/Logo';

type AuthVisualProps = {
  description: string;
};

export function AuthVisual({ description }: AuthVisualProps) {
  return (
    <section className="relative flex min-h-[420px] w-full flex-col justify-between overflow-hidden rounded-2xl bg-[#10131A] p-8 text-white sm:p-12 lg:w-1/2">
      <img
        src="/signup-visual.png"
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

      <div className="relative z-10 mt-8 mb-9 max-w-lg">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#ECE89D]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#ECE89D]" />
          Active Hiring Ecosystem
        </div>

        <h2 className="mb-3 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
          Your next opportunity starts here.
        </h2>

        <p className="text-base leading-relaxed text-[#d6d9ef]/85 sm:text-lg">
          {description}
        </p>
      </div>
    </section>
  );
}
import type { HomeSection } from '../../data/home';
import { HomeButton } from '../ui/HomeButton';

export function HomeActions({ content, hero = false }: { content: HomeSection; hero?: boolean }) {
  return (
    <div className="flex flex-wrap gap-3 sm:gap-4">
      <HomeButton {...content.primary} large />
      <HomeButton {...content.secondary} tone={hero ? 'outline' : 'dark'} large />
    </div>
  );
}

export function Hero({ content, welcome }: { content: HomeSection; welcome: boolean }) {
  return (
    <section className="relative isolate flex min-h-[480px] items-center overflow-hidden rounded-2xl bg-[#10131a] text-white shadow-xl sm:min-h-[540px] lg:min-h-[600px]">
      <img src="/home-hero.jpg" alt="" fetchPriority="high" className="absolute inset-0 -z-20 size-full object-cover object-[75%_center] md:object-center" />
      <div className="absolute inset-0 -z-10 bg-linear-to-r from-[#10131a]/95 via-[#10131a]/80 to-[#10131a]/50 md:from-[#10131a] md:from-30% md:via-[#10131a]/85 md:to-[#10131a]/15" />
      <div className="flex w-full max-w-2xl flex-col items-start gap-6 px-6 py-14 sm:px-12 lg:px-16">
        {welcome && (
          <span className="rounded-full border border-primary-container/30 bg-primary-container/10 px-3 py-1 text-xs font-bold uppercase tracking-wide text-primary-container">
            Welcome back
          </span>
        )}
        <h1 className="text-[clamp(2rem,5vw,3.75rem)] leading-[1.1] font-extrabold tracking-[-0.035em] text-balance">
          {content.title}
        </h1>
        <p className="max-w-lg text-[17px] leading-relaxed text-white/85 sm:text-[19px]">{content.description}</p>
        <HomeActions content={content} hero />
      </div>
    </section>
  );
}

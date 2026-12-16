import { journeys } from '../../data/home';
import { AudienceCard, JourneyCard } from '../ui/AudienceCard';

export function Audience({ hiringHref, guest }: { hiringHref: string; guest: boolean }) {
  const cards = journeys.map((journey) => {
    const recruiter = journey.action.href === '/recruiter/jobs';
    return {
      journey,
      recruiter,
      href: recruiter ? hiringHref : journey.action.href,
    };
  });

  return (
    <>
      <section aria-label="Explore KhdimaLink" className="grid gap-6 md:grid-cols-2">
        {cards.map((card) => (
          <AudienceCard key={card.journey.audience} {...card} guest={guest} />
        ))}
      </section>
      <section aria-labelledby="how-it-works">
        <div className="mb-10 text-center">
          <p className="inline-flex items-center gap-2 text-xs font-bold tracking-wider text-secondary uppercase">
            <span className="size-2.5 rounded-full bg-primary-container" />
            How KhdimaLink works
          </p>
          <h2 id="how-it-works" className="my-2 text-3xl font-bold tracking-tight lg:text-headline-lg">
            One Platform, Two Journeys
          </h2>
          <p className="text-lg text-secondary">Everything you need to find opportunities or hire the right talent.</p>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          {cards.map((card) => <JourneyCard key={card.journey.audience} {...card} />)}
        </div>
      </section>
    </>
  );
}

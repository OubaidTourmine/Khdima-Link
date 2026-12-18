import type { journeys } from '../../data/home';
import { Icon } from './Icon';
import { HomeButton } from './HomeButton';

type CardProps = {
  journey: typeof journeys[number];
  recruiter: boolean;
  href: string;
};

function JourneyAction({ journey, href, recruiter }: CardProps) {
  return (
    <div className="mt-auto pt-6">
      <HomeButton href={href} label={journey.action.label} tone={recruiter ? 'dark' : 'yellow'} />
    </div>
  );
}

export function AudienceCard({ guest, ...card }: CardProps & { guest: boolean }) {
  const { journey, recruiter } = card;

  return (
    <article className={`group flex flex-col gap-6 rounded-2xl border border-outline-variant/30 p-6 transition-shadow hover:shadow-md sm:flex-row md:flex-col lg:flex-row xl:p-8 ${recruiter ? 'bg-white' : 'bg-surface-container-low'}`}>
      <div className="flex flex-1 flex-col">
        <p className="flex items-center gap-2 text-xs font-bold tracking-wider text-secondary uppercase">
          <span className={`size-2.5 rounded-full ${recruiter ? 'bg-secondary' : 'bg-on-surface'}`} />
          {journey.audience}
        </p>
        <h2 className="my-3 text-[28px] leading-tight font-bold tracking-tight">{journey.title}</h2>
        <p className="text-[15px] leading-relaxed text-secondary">
          {journey.description}{guest && journey.guestSuffix}.
        </p>
        <JourneyAction {...card} />
      </div>
      <div className="h-44 overflow-hidden rounded-xl sm:w-[35%] md:w-full lg:w-[35%]">
        <img src={journey.image} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-105" />
      </div>
    </article>
  );
}

export function JourneyCard(card: CardProps) {
  const { journey, recruiter } = card;

  return (
    <article className="flex flex-col rounded-2xl border border-outline-variant/30 bg-white p-6 sm:p-8">
      <div className="mb-6 flex items-start gap-4 border-b border-outline-variant/30 pb-6">
        <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${recruiter ? 'bg-[#10131a] text-primary-container' : 'bg-primary-container'}`}>
          <Icon name={journey.icon} />
        </span>
        <div>
          <h3 className="text-xl font-bold">{journey.audience}</h3>
          <p className="mt-1 text-sm text-secondary">{journey.intro}</p>
        </div>
      </div>
      <ol className="space-y-4">
        {journey.steps.map(([icon, title, detail], index) => (
          <li key={title} className="flex gap-3">
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-container-low">
              <Icon name={icon} className="text-[18px]" />
            </span>
            <div>
              <h4 className="text-[15px] font-bold">{index + 1}. {title}</h4>
              <p className="mt-1 text-sm text-secondary">{detail}</p>
            </div>
          </li>
        ))}
      </ol>
      <JourneyAction {...card} />
    </article>
  );
}

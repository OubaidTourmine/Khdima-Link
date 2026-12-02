import { Button } from './Button';
import { Icon } from './Icon';

type AudienceCardProps = {
  audience: string;
  title: string;
  description: string;
  actionLabel: string;
  href: string;
  imageSrc: string;
  imageAlt: string;
  tone?: 'soft' | 'light';
};

export function AudienceCard({
  audience,
  title,
  description,
  actionLabel,
  href,
  imageSrc,
  imageAlt,
  tone = 'soft'
}: AudienceCardProps) {

  // Default colors
  let cardColor = 'bg-surface-container-low';
  let dotColor = 'bg-on-surface';
  let buttonColor = 'bg-primary-container text-on-surface hover:bg-primary-fixed-dim shadow-[0_4px_16px_rgba(236,232,157,0.4)]';

  // Change colors when tone is light
  if (tone === 'light') {
    cardColor = 'bg-surface';
    dotColor = 'bg-primary';
    buttonColor = 'bg-on-surface text-white hover:bg-inverse-surface';
  }

  return (
    <article className={`group relative overflow-hidden rounded-2xl border border-outline-variant/30 p-6 sm:p-8 transition-all duration-300 hover:shadow-md ${cardColor}`}>

      {/* Main content */}
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-stretch sm:justify-between">

        {/* Text and button */}
        <div className="z-10 flex flex-1 flex-col justify-between">

          {/* Text content */}
          <div className="flex flex-col gap-2.5">

            {/* Audience label */}
            <div className="inline-flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${dotColor}`} />

              <span className="font-label-md text-label-md font-bold uppercase tracking-wider text-secondary">
                {audience}
              </span>
            </div>

            {/* Card title */}
            <h3 className="font-headline-sm text-[26px] font-bold tracking-tight text-on-surface sm:text-[28px]">
              {title}
            </h3>

            {/* Card description */}
            <p className="max-w-sm font-body-md text-body-md leading-relaxed text-secondary">
              {description}
            </p>

          </div>

          {/* Card button */}
          <div className="pt-6">
            <Button
              href={href}
              className={`gap-2 rounded-full px-6 py-3 font-label-lg text-label-lg font-bold shadow-[0_4px_16px_rgba(23,27,43,0.18)] hover:-translate-y-0.5 active:translate-y-0 ${buttonColor}`}
            >
              <span>{actionLabel}</span>

              <Icon
                name="arrow_forward"
                className="text-[18px]"
              />
            </Button>
          </div>

        </div>

        {/* Card image */}
        <div className="flex h-[170px] w-full shrink-0 items-center justify-center sm:w-[190px]">
          <img
            src={imageSrc}
            alt={imageAlt}
            className="max-h-full max-w-full object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-105"
          />
        </div>

      </div>
    </article>
  );
}

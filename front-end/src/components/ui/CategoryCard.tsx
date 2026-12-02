
import { Icon } from './Icon';

// Information for one category card
export type CategoryCardProps = {
  icon: string;
  title: string;
  jobs: string;
  description: string;
};

export function CategoryCard({
  icon,
  title,
  jobs,
  description
}: CategoryCardProps) {

  return (
    <a
      href="#find-jobs"
      className="group flex w-[275px] shrink-0 flex-col justify-between rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-6 transition-all duration-300 hover:bg-surface-container hover:shadow-sm sm:w-[290px]"
    >

      {/* Card content */}
      <div className="flex flex-col">

        {/* Category icon */}
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-full bg-primary-container text-on-surface transition-transform group-hover:scale-110">
          <Icon
            name={icon}
            className="text-[24px]"
          />
        </div>

        {/* Category title */}
        <h3 className="mb-1 font-headline-sm text-[20px] font-bold text-on-surface">
          {title}
        </h3>

        {/* Number of jobs */}
        <span className="mb-3 text-body-sm font-medium text-secondary">
          {jobs} jobs
        </span>

        {/* Category description */}
        <p className="text-body-sm leading-relaxed text-secondary">
          {description}
        </p>

      </div>
    </a>
  );
}

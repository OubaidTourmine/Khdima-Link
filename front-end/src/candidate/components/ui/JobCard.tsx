import { Icon } from '../../../components/ui/Icon';
import type { Job } from '../../types/job';

interface JobCardProps {
  job: Job;
}

export function JobCard({ job }: JobCardProps) {
  const companyInitial = job.company.trim().charAt(0).toUpperCase();

  return (
    <article className="rounded-2xl bg-white p-6 shadow-sm transition-all duration-300 hover:shadow-md motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none sm:p-7">
      <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <div aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-inverse-surface text-xl font-bold text-white">
            {companyInitial || <Icon name="work_outline" className="text-xl" />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="wrap-anywhere text-xl font-bold text-on-surface">{job.title}</h2>
            <p className="mt-1 text-sm text-secondary">{job.company}</p>
            <div className="mt-3 flex items-center gap-1.5 text-sm text-secondary">
              <span aria-hidden="true" className="flex shrink-0">
                <Icon name="location_on" className="text-[18px]" />
              </span>
              <span>{job.city}</span>
            </div>
            {job.skills.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {job.skills.map((skill) => (
                  <li key={skill} className="rounded-full bg-tertiary-container px-2.5 py-0.5 text-xs font-semibold text-on-tertiary-container">
                    {skill}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <a
          href={`/candidate/jobs/${job.id}`}
          className="inline-flex w-full shrink-0 items-center justify-center rounded-xl bg-primary-container px-5 py-2.5 text-sm font-bold text-on-surface transition-colors hover:bg-primary-fixed-dim motion-reduce:transition-none sm:w-auto"
        >
          View Details
        </a>
      </div>
    </article>
  );
}

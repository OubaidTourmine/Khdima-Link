import { Icon } from '../../../components/ui/Icon';
import type { Job } from '../../types/job';

interface JobCardProps {
  job: Job;
}

export function JobCard({ job }: JobCardProps) {
  const companyInitial = job.company.trim().charAt(0).toUpperCase();

  return (
    <article className="rounded-2xl bg-white p-6 shadow-sm transition-all duration-300 hover:shadow-md motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none sm:p-7">
      <div className="flex flex-col gap-5 md:flex-row md:items-center md:gap-8">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <div aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-inverse-surface text-xl font-bold text-white">
            {companyInitial || <Icon name="work_outline" className="text-xl" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="wrap-anywhere text-xl font-bold tracking-tight text-on-surface">{job.title}</h2>
              <span className="rounded-full bg-primary-container px-2.5 py-1 text-[11px] font-bold leading-none text-on-surface">
                {job.workMode}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-secondary">
              {job.companyId ? (
                <a href={`/candidate/companies/${job.companyId}`} className="wrap-anywhere font-semibold text-on-surface underline underline-offset-4">
                  {job.company}
                </a>
              ) : <span className="wrap-anywhere font-semibold text-on-surface">{job.company}</span>}
              <span className="inline-flex min-w-0 items-center gap-1">
                <span aria-hidden="true" className="mr-1 size-1 shrink-0 rounded-full bg-surface-container-highest" />
                <span aria-hidden="true" className="flex shrink-0">
                  <Icon name="location_on" className="text-[15px]" />
                </span>
                <span className="wrap-anywhere">{job.city}</span>
              </span>
            </div>
            {job.description?.trim() && (
              <p className="mt-3 line-clamp-2 wrap-anywhere text-[15px] leading-6 text-secondary">
                {job.description}
              </p>
            )}
            {job.skills.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {job.skills.map((skill) => (
                  <li key={skill} className="wrap-anywhere rounded-lg bg-surface-container-low px-2.5 py-1 text-xs font-semibold text-on-surface">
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

import type { MouseEvent } from 'react';
import type { Job } from '../../types/job';


interface JobDetailsProps {
  job: Job;
  onApply?: (path: string) => void;
}

export function JobDetails({ job, onApply }: JobDetailsProps) {
  const applyPath = `/candidate/jobs/${job.id}/apply`;

  function handleApply(event: MouseEvent<HTMLAnchorElement>) {
    if (!onApply || event.defaultPrevented || event.button !== 0 || event.metaKey ||
      event.ctrlKey || event.shiftKey || event.altKey) return;

    event.preventDefault();
    onApply(applyPath);
  }
  const responsibilities = job.responsibilities ?? [];

  return (
    <div className="space-y-6 wrap-anywhere">
      <section className="rounded-3xl border border-outline-variant/40 bg-surface-container-lowest p-4 shadow-sm sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-3 sm:gap-5">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-inverse-surface text-xl font-bold text-inverse-on-surface shadow-md sm:size-16 sm:rounded-2xl sm:text-2xl">
              {job.company.charAt(0).toUpperCase()}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-sm text-secondary">
                <span className="font-bold text-on-surface">{job.company}</span>
                {job.companyId && (
                  <a className="font-semibold underline underline-offset-4 hover:text-on-surface" href={`/candidate/companies/${job.companyId}`}>
                    View Company Profile
                  </a>
                )}
              </div>

              <h1 className="mt-2 text-2xl font-bold tracking-tight sm:mt-3 sm:text-4xl xl:text-5xl">
                {job.title}
              </h1>

              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-secondary">
                <span>{job.city}</span>
                <span>{job.workMode}</span>
                <span>Applications open</span>
              </div>
            </div>
          </div>

          <a
            href={applyPath}
            onClick={handleApply}
            className="flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-primary-container px-7 font-bold text-black transition hover:bg-primary-fixed-dim"
          >
            Apply now
          </a>
        </div>
      </section>

      <section className="rounded-3xl border border-outline-variant/40 bg-surface-container-lowest p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="h-8 w-2 rounded-full bg-primary" aria-hidden="true" />
          <h2 className="text-2xl font-bold">About the job</h2>
        </div>
        <p className="mt-5 max-w-4xl text-base leading-8 text-secondary">
          {job.description}
        </p>
      </section>

      <section className="rounded-3xl border border-outline-variant/40 bg-surface-container-lowest p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="h-8 w-2 rounded-full bg-primary" aria-hidden="true" />
          <h2 className="text-2xl font-bold">Requirements</h2>
        </div>

        {job.requirements.length > 0 ? (
          <ul className="mt-5 space-y-4">
            {job.requirements.map((requirement) => (
              <li key={requirement} className="flex gap-3 text-secondary">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-container text-sm font-bold text-on-primary-container">
                  ✓
                </span>
                <span className="leading-6">{requirement}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-5 text-secondary">
            The employer has not added specific requirements for this role yet.
          </p>
        )}
      </section>

      <section className="rounded-3xl border border-outline-variant/40 bg-surface-container-lowest p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="h-8 w-2 rounded-full bg-primary" aria-hidden="true" />
          <h2 className="text-2xl font-bold">Responsibilities</h2>
        </div>
        {responsibilities?.length > 0 && (
          <ul className="mt-5 space-y-4">
            {
              responsibilities.map((responsibilities) => (
                <li key={responsibilities} className="flex gap-3 text-secondary">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-container text-sm font-blod text-on-primary-container" >
                    ✓
                  </span>
                  <span className="leading-6">{responsibilities}</span>
                </li>
              ))}
          </ul>

        )}
      </section>

    </div>
  );
}

import type { ReactNode } from 'react';
import type { RecruiterJob } from '../../types/recruiterJob';
import { RecruiterJobAvatar } from './RecruiterJobAvatar';

const jobStatuses = {
  DRAFT: { label: 'Draft', classes: 'bg-tertiary-container text-on-tertiary-container' },
  PUBLISHED: { label: 'Published', classes: 'bg-primary-container text-on-primary-fixed' },
  CLOSED: { label: 'Closed', classes: 'bg-secondary-container text-on-secondary-container' },
};

export function RecruiterJobCardSummary({ job, children }: {
  job: Pick<RecruiterJob, 'title' | 'status'>;
  children: ReactNode;
}) {
  const status = jobStatuses[job.status];

  return (
    <div className="flex min-w-0 flex-1 items-start gap-4">
      <RecruiterJobAvatar title={job.title} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="wrap-anywhere text-xl font-bold text-on-surface">{job.title}</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.classes}`}>
            {status.label}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-secondary">
          {children}
        </div>
      </div>
    </div>
  );
}

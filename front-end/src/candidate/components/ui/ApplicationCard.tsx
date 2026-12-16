import { ApplicationMessageLink } from '../../../components/ui/ApplicationMessageLink';
import { Icon } from '../../../components/ui/Icon';
import type { ApplicationRecord, ApplicationStatus } from '../../types/application';

interface ApplicationCardProps {
  application: ApplicationRecord;
}

const statusClasses: Record<ApplicationStatus, string> = {
  Submitted: 'bg-secondary-container text-on-secondary-fixed-variant',
  'Under Review': 'bg-tertiary-container text-on-tertiary-container',
  Shortlisted: 'bg-primary-container text-on-primary-fixed',
  Interview: 'bg-tertiary-container text-on-tertiary-container',
  Accepted: 'bg-green-100 text-green-800',
  Rejected: 'bg-error-container text-on-error-container',
};

export function ApplicationCard({ application }: ApplicationCardProps) {
  const companyInitial = application.company.trim().charAt(0).toUpperCase();

  return (
    <article className="rounded-2xl bg-white p-6 shadow-sm transition-all duration-300 hover:shadow-md motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none sm:p-7">
      <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <div aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-inverse-surface text-xl font-bold text-white">
            {companyInitial || <Icon name="work_outline" className="text-xl" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="wrap-anywhere text-xl font-bold text-on-surface">{application.jobTitle}</h2>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusClasses[application.status]}`}>
                {application.status}
              </span>
            </div>
            <p className="mt-1 text-sm text-secondary">{application.company}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="flex shrink-0"><Icon name="calendar_today" className="text-[18px]" /></span>
                Applied {application.submittedAt}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="flex shrink-0"><Icon name="location_on" className="text-[18px]" /></span>
                {application.location}
              </span>
              <span>{application.workMode}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <ApplicationMessageLink role="candidate" applicationId={application.id} status={application.status} />
          <a
            href={`/candidate/applications/${application.id}`}
            className="inline-flex w-full shrink-0 items-center justify-center rounded-xl bg-primary-container px-5 py-2.5 text-sm font-bold text-on-surface transition-colors hover:bg-primary-fixed-dim motion-reduce:transition-none sm:w-auto"
          >
            View Details
          </a>
        </div>
      </div>
    </article>
  );
}

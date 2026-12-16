import { Icon } from '../../../components/ui/Icon';
import type { RecruiterJob } from '../../types/recruiterJob';
import { RecruiterJobCardSummary } from './RecruiterJobCardSummary';

interface RecruiterApplicationJobCardProps {
    job: RecruiterJob;
}

const workModes = {
    REMOTE: 'Remote',
    HYBRID: 'Hybrid',
    ONSITE: 'On-site',
};

export function RecruiterApplicationJobCard({ job }: RecruiterApplicationJobCardProps) {
    const actionColor = job.status === 'PUBLISHED'
        ? 'bg-primary-container hover:bg-primary-fixed-dim'
        : 'bg-surface-container hover:bg-surface-container-high';

    return (
        <article className="rounded-2xl bg-white p-6 shadow-sm transition-all duration-300 hover:shadow-md motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none sm:p-7">
            <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
                <RecruiterJobCardSummary job={job}>
                    <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className="flex shrink-0"><Icon name="location_on" className="text-[18px]" /></span>
                        {job.location} ({workModes[job.workMode]})
                    </span>
                    {typeof job.applicationsCount === 'number' && (
                        <span className="inline-flex items-center gap-1.5">
                            <span aria-hidden="true" className="flex shrink-0"><Icon name="group" className="text-[18px]" /></span>
                            <span>
                                {job.applicationsCount}{' '}
                                {job.applicationsCount === 1 ? 'application' : 'applications'} received
                            </span>
                        </span>
                    )}
                </RecruiterJobCardSummary>
                <a
                    href={`/recruiter/jobs/${job.id}/applications`}
                    className={`inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-on-surface transition-colors motion-reduce:transition-none sm:w-auto ${actionColor}`}
                >
                    View Applications
                </a>
            </div>
        </article>
    );
}

import type { RecruiterApplication } from '../../types/recruiterApplication';
import { Icon } from '../../../components/ui/Icon';

interface RecruiterApplicantCardProps {
    application: Pick<RecruiterApplication, 'id' | 'candidateId' | 'candidateName' | 'avatarUrl' | 'candidateRole' | 'candidateLocation' | 'status' | 'createdAt'>;
    jobId: number;
}

const statusLabels = {
    SUBMITTED: 'Submitted',
    UNDER_REVIEW: 'Under Review',
    SHORTLISTED: 'Shortlisted',
    INTERVIEW: 'Interview',
    ACCEPTED: 'Accepted',
    REJECTED: 'Rejected',
};

const statusStyles = {
    SUBMITTED: 'bg-slate-100 text-slate-800',
    UNDER_REVIEW: 'bg-yellow-100 text-yellow-800',
    SHORTLISTED: 'bg-lime-100 text-lime-800',
    INTERVIEW: 'bg-blue-100 text-blue-800',
    ACCEPTED: 'bg-green-100 text-green-800',
    REJECTED: 'bg-red-100 text-red-800',
};


export function RecruiterApplicantCard({ application, jobId }: RecruiterApplicantCardProps) {
    const candidateName = application.candidateName || (application.candidateId === null
        ? `Applicant #${application.id}` : `Candidate #${application.candidateId}`);
    const initials = candidateName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();


    const avatarInitials = application.candidateName ? initials : 'C';
    const detailsLinkColor = application.status === 'REJECTED'
        ? 'bg-secondary-container text-on-secondary-fixed-variant hover:bg-secondary-fixed'
        : 'bg-primary-container text-on-surface hover:bg-primary-fixed-dim';

    const formattedDate = new Date(
        application.createdAt
    ).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
    });

    return (
        <div className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-center">

                {/* Profile picture */}
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-container font-semibold">
                    {application.avatarUrl ? (
                        <img
                            src={application.avatarUrl}
                            alt={candidateName}
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <span>{avatarInitials}</span>
                    )}
                </div>

                {/* Candidate information */}
                <div className="min-w-0 flex-1">

                    {/* Name and status */}
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="break-words text-lg font-bold">
                            {candidateName}
                        </h2>

                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[application.status]}`}>
                            {statusLabels[application.status]}
                        </span>
                    </div>

                    {/* Candidate role */}
                    {application.candidateRole && (
                        <p className="text-sm text-secondary">
                            {application.candidateRole}
                        </p>
                    )}

                    {/* Application date and location */}
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-secondary">
                        <span className="inline-flex items-center gap-1">
                            <Icon
                                name="calendar_today"
                                className="text-[16px]"
                            />
                            Applied {formattedDate}
                        </span>

                        {application.candidateLocation && (
                            <span className="inline-flex items-center gap-1">
                                <Icon
                                    name="location_on"
                                    className="text-[16px]"
                                />
                                {application.candidateLocation}
                            </span>
                        )}
                    </div>
                </div>

            </div>
            <a
                href={`/recruiter/jobs/${jobId}/applications/${application.id}`}
                className={`inline-flex shrink-0 items-center justify-center gap-2 self-end rounded-xl px-5 py-2.5 text-sm font-bold transition-colors motion-reduce:transition-none sm:self-auto ${detailsLinkColor}`}
            >
                View Details
            </a>
        </div>
    );
}

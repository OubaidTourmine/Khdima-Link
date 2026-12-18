import { useEffect, useState } from 'react';
import { RecruiterPageHeading } from '../components/ui/RecruiterPageHeading';
import { Sidebar } from '../../components/site/Sidebar';
import { Topbar } from '../../components/site/Topbar';
import { Icon } from '../../components/ui/Icon';
import { BackLink } from '../../components/ui/BackLink';
import { ConfirmationDialog } from '../../components/ui/ConfirmationDialog';
import { recruiterNavigationItems } from '../data/navigations';
import type {
    InterviewConfirmationAction,
    InterviewDecision,
    InterviewSchedule,
} from '../types/interviewDetails';
import { InterviewScheduleForm } from '../components/sites/InterviewScheduleForm';
import { RecruiterInterviewOverview } from '../components/ui/RecruiterInterviewOverview';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import {
    completeRecruiterInterview,
    decideRecruiterInterview,
    getRecruiterApplicationInterview,
    getRecruiterInterviewById,
    RECRUITER_HIRING_URL,
    scheduleRecruiterInterview,
    updateRecruiterInterview,
    type AllowedInterviewDuration,
    type ApiInterviewDetail,
    type RecruiterApplicationInterviewDetail,
    type UpdateInterviewInput,
} from '../services/recruiterInterviewsService';
import { getInitials } from '../utils/interviewSchedule';

function toInterviewSchedule(interview: ApiInterviewDetail): InterviewSchedule {
    const duration = (
        interview.durationMinutes === 30
        || interview.durationMinutes === 45
        || interview.durationMinutes === 60
    )
        ? (interview.durationMinutes as AllowedInterviewDuration)
        : 45;

    return {
        startsAt: interview.startsAt,
        endsAt: interview.endsAt,
        timeZone: interview.timezone,
        durationMinutes: duration,
        local: interview.local,
        format: interview.format === 'VIDEO' ? 'video' : 'in-person',
        meetingUrl: interview.meetingUrl ?? '',
        address: interview.location ?? '',
    };
}

function toDecision(state: RecruiterApplicationInterviewDetail['state']): InterviewDecision {
    if (state === 'ACCEPTED') return 'accepted';
    if (state === 'REJECTED') return 'rejected';
    return 'pending';
}

export function RecruiterInterviewDetailsPage({ interviewId }: { interviewId: string }) {
    const { request } = useAuthenticatedApi(RECRUITER_HIRING_URL);
    const params = new URLSearchParams(window.location.search);

    const queryJobId = Number(params.get('jobId'));
    const queryApplicationId = Number(params.get('applicationId'));

    const isNewRoute = interviewId === 'new';
    const numericInterviewId = Number(interviewId);
    const hasValidNewTarget = isNewRoute
        && Number.isSafeInteger(queryApplicationId)
        && queryApplicationId > 0;
    const hasValidInterviewId = !isNewRoute
        && Number.isSafeInteger(numericInterviewId)
        && numericInterviewId > 0;

    const [loadState, setLoadState] = useState<'loading' | 'ready' | 'not-found' | 'error'>(
        hasValidNewTarget || hasValidInterviewId ? 'loading' : 'not-found',
    );
    const [loadError, setLoadError] = useState<string>('Could not load interview details.');
    const [detail, setDetail] = useState<RecruiterApplicationInterviewDetail | null>(null);
    const [editing, setEditing] = useState(false);
    const [isSavingSchedule, setIsSavingSchedule] = useState(false);
    const [isApplyingAction, setIsApplyingAction] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [action, setAction] = useState<InterviewConfirmationAction | null>(null);

    useEffect(() => {
        if (!hasValidNewTarget && !hasValidInterviewId) {
            setLoadState('not-found');
            return;
        }

        const controller = new AbortController();
        setLoadState('loading');
        setActionError(null);

        const loader = isNewRoute
            ? getRecruiterApplicationInterview(request, queryApplicationId, controller.signal)
            : getRecruiterInterviewById(request, numericInterviewId, controller.signal);

        loader
            .then((loaded) => {
                if (controller.signal.aborted) return;
                setDetail(loaded);
                if (isNewRoute && loaded.interview) {
                    const resolvedJobId = loaded.application.jobId
                        ?? (Number.isSafeInteger(queryJobId) && queryJobId > 0 ? queryJobId : undefined);
                    const nextQuery = new URLSearchParams();
                    if (resolvedJobId) nextQuery.set('jobId', String(resolvedJobId));
                    nextQuery.set('applicationId', String(loaded.application.id));
                    window.history.replaceState(
                        {},
                        '',
                        `/recruiter/interviews/${loaded.interview.id}?${nextQuery.toString()}`,
                    );
                } else if (isNewRoute && loaded.state === 'NOT_SCHEDULED') {
                    setEditing(true);
                }
                setLoadState('ready');
            })
            .catch((err: unknown) => {
                if (controller.signal.aborted) return;
                const message = err instanceof Error ? err.message : 'Could not load interview details.';
                if (message.toLowerCase().includes('not found')) {
                    setLoadState('not-found');
                } else {
                    setLoadError(message);
                    setLoadState('error');
                }
            });

        return () => controller.abort();
    }, [request, isNewRoute, hasValidNewTarget, hasValidInterviewId, queryApplicationId, queryJobId, numericInterviewId]);

    const resolvedJobId = detail?.application.jobId
        ?? (Number.isSafeInteger(queryJobId) && queryJobId > 0 ? queryJobId : undefined);
    const applicationLink = detail && resolvedJobId
        ? `/recruiter/jobs/${resolvedJobId}/applications/${detail.application.id}`
        : null;

    async function handleSaveSchedule(input: UpdateInterviewInput) {
        if (!detail) return;
        setIsSavingSchedule(true);
        setActionError(null);

        try {
            if (!detail.interview) {
                const created = await scheduleRecruiterInterview(request, {
                    applicationId: detail.application.id,
                    ...input,
                });
                setDetail((current) =>
                    current
                        ? {
                            ...current,
                            application: { ...current.application, status: 'INTERVIEW' },
                            interview: created,
                            state: 'SCHEDULED',
                        }
                        : current,
                );
                const nextQuery = new URLSearchParams();
                if (resolvedJobId) nextQuery.set('jobId', String(resolvedJobId));
                nextQuery.set('applicationId', String(detail.application.id));
                window.history.replaceState(
                    {},
                    '',
                    `/recruiter/interviews/${created.id}?${nextQuery.toString()}`,
                );
            } else {
                const updated = await updateRecruiterInterview(request, detail.interview.id, input);
                setDetail((current) =>
                    current ? { ...current, interview: updated } : current,
                );
            }
            setEditing(false);
        } finally {
            setIsSavingSchedule(false);
        }
    }

    async function handleConfirmAction() {
        if (!detail?.interview || !action || isApplyingAction) return;
        setIsApplyingAction(true);
        setActionError(null);

        try {
            if (action === 'complete') {
                const completed = await completeRecruiterInterview(request, detail.interview.id);
                setDetail((current) =>
                    current
                        ? {
                            ...current,
                            interview: completed,
                            state: 'COMPLETED_PENDING_DECISION',
                        }
                        : current,
                );
            } else {
                const decided = await decideRecruiterInterview(
                    request,
                    detail.interview.id,
                    action === 'accept' ? 'ACCEPTED' : 'REJECTED',
                );
                setDetail(decided);
            }
            setAction(null);
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Could not update interview.');
            setAction(null);
        } finally {
            setIsApplyingAction(false);
        }
    }

    const candidateName = detail
        ? (detail.application.candidateName === 'Candidate'
            ? `Applicant #${detail.application.id}`
            : detail.application.candidateName)
        : '';
    const candidateInitials = getInitials(candidateName);
    const jobTitle = detail
        ? (detail.application.jobTitle === 'Job' && resolvedJobId
            ? `Job #${resolvedJobId}`
            : detail.application.jobTitle)
        : '';

    const schedule = detail?.interview ? toInterviewSchedule(detail.interview) : null;
    const isCompleted = detail?.interview?.status === 'COMPLETED';
    const isScheduled = detail?.interview?.status === 'SCHEDULED';
    const decision = detail ? toDecision(detail.state) : 'pending';

    const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-xl bg-primary-container px-5 py-3 text-sm font-bold hover:bg-primary-fixed-dim disabled:opacity-50';
    const statusLabel = editing
        ? 'Scheduling in Progress'
        : !detail?.interview
            ? (decision !== 'pending' ? `Candidate ${decision === 'accepted' ? 'Accepted' : 'Rejected'}` : 'Not Scheduled')
            : isCompleted
                ? 'Completed'
                : 'Upcoming';

    return (
        <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
            <Sidebar
                items={recruiterNavigationItems}
                activePath="/recruiter/interviews"
                navigationLabel="Recruiter navigation"
            />
            <div className="min-w-0 flex-1">
                <Topbar pageTitle="Interview Details" workspaceTitle="Recruiter Workspace" />
                <main className="space-y-6 p-4 sm:p-8">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <BackLink href={isNewRoute && applicationLink ? applicationLink : '/recruiter/interviews'}>
                            {isNewRoute && applicationLink ? 'Back to Application' : 'Back to Interviews'}
                        </BackLink>
                        {!isNewRoute && applicationLink && (
                            <a
                                href={applicationLink}
                                className="text-sm font-semibold text-secondary underline hover:text-on-surface"
                            >
                                View Application
                            </a>
                        )}
                    </div>

                    {loadState === 'loading' ? (
                        <p role="status" className="rounded-2xl bg-white p-6 text-secondary">
                            Loading interview details…
                        </p>
                    ) : loadState === 'error' ? (
                        <p role="alert" className="rounded-2xl bg-white p-6 text-error">
                            {loadError}
                        </p>
                    ) : loadState === 'not-found' || !detail ? (
                        <section className="rounded-2xl bg-white p-6">
                            <RecruiterPageHeading
                                title="Interview not found"
                                description="Return to Interviews and select an available candidate."
                            />
                        </section>
                    ) : (
                        <>
                            <header className="flex flex-wrap items-center justify-between gap-4">
                                <div className="flex min-w-0 items-center gap-3">
                                    <div
                                        aria-hidden="true"
                                        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-inverse-surface font-bold text-white"
                                    >
                                        {candidateInitials}
                                    </div>
                                    <div className="min-w-0">
                                        <RecruiterPageHeading title={candidateName} description={jobTitle} />
                                    </div>
                                </div>
                                <span
                                    className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
                                        editing || isScheduled ? 'bg-primary-container' : 'bg-surface-container-high'
                                    }`}
                                >
                                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                                    {statusLabel}
                                </span>
                            </header>

                            {actionError && (
                                <p role="alert" className="rounded-2xl bg-error-container/40 p-4 text-sm text-error">
                                    {actionError}
                                </p>
                            )}

                            {editing ? (
                                <InterviewScheduleForm
                                    candidateName={candidateName}
                                    initialSchedule={schedule}
                                    isSubmitting={isSavingSchedule}
                                    onSave={handleSaveSchedule}
                                    onCancel={() => setEditing(false)}
                                />
                            ) : !schedule ? (
                                decision !== 'pending' ? (
                                    <section className="rounded-2xl border border-outline-variant/30 bg-white p-6">
                                        <div
                                            role="status"
                                            className={`flex items-start gap-3 rounded-xl border p-4 ${
                                                decision === 'accepted'
                                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                                    : 'border-rose-200 bg-rose-50 text-rose-800'
                                            }`}
                                        >
                                            <Icon
                                                name={decision === 'accepted' ? 'check_circle' : 'cancel'}
                                                className="text-[28px]"
                                            />
                                            <div>
                                                <p className="text-xs font-bold uppercase">
                                                    Decision: Candidate {decision}
                                                </p>
                                                <p className="mt-1 text-sm">
                                                    Candidate has been {decision} for {jobTitle}.
                                                </p>
                                            </div>
                                        </div>
                                    </section>
                                ) : (
                                    <section className="flex flex-col items-center rounded-2xl border border-outline-variant/30 bg-white px-6 py-10 text-center">
                                        <span className="mb-4 rounded-2xl bg-surface-container-low p-4">
                                            <Icon name="event_upcoming" className="text-[28px]" />
                                        </span>
                                        <h2 className="text-lg font-bold">No Interview Scheduled</h2>
                                        <p className="mb-6 mt-2 max-w-md text-sm leading-relaxed text-secondary">
                                            This candidate has not been scheduled for an interview yet. Pick a time and format to send an invite.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setEditing(true)}
                                            className={primaryButton}
                                        >
                                            <Icon name="edit_calendar" className="text-[18px]" />
                                            Schedule Interview
                                        </button>
                                    </section>
                                )
                            ) : (
                                <>
                                    <RecruiterInterviewOverview
                                        key={JSON.stringify(schedule)}
                                        candidateName={candidateName}
                                        jobTitle={jobTitle}
                                        schedule={schedule}
                                        completed={Boolean(isCompleted)}
                                        onEdit={() => setEditing(true)}
                                    />

                                    {isScheduled ? (
                                        <div className="flex justify-end">
                                            <button
                                                type="button"
                                                disabled={isApplyingAction}
                                                onClick={() => setAction('complete')}
                                                className={primaryButton}
                                            >
                                                <Icon name="check_circle" className="text-[18px]" />
                                                Mark as Completed
                                            </button>
                                        </div>
                                    ) : (
                                        <section className="rounded-2xl border border-outline-variant/30 bg-white p-5 sm:p-7">
                                            <div className="flex flex-wrap items-center justify-between gap-5">
                                                <div>
                                                    <h2 className="text-lg font-bold">Final Decision</h2>
                                                    <p className="mt-1 text-sm text-secondary">
                                                        Choose the final result for this candidate.
                                                    </p>
                                                </div>
                                                {decision === 'pending' && (
                                                    <div className="flex flex-wrap gap-3">
                                                        <button
                                                            type="button"
                                                            disabled={isApplyingAction}
                                                            onClick={() => setAction('reject')}
                                                            className="inline-flex items-center gap-2 rounded-xl border border-outline-variant/50 px-5 py-3 text-sm font-semibold disabled:opacity-50"
                                                        >
                                                            <Icon name="close" className="text-[18px]" />
                                                            Reject Candidate
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={isApplyingAction}
                                                            onClick={() => setAction('accept')}
                                                            className={primaryButton}
                                                        >
                                                            <Icon name="check" className="text-[18px]" />
                                                            Accept Candidate
                                                        </button>
                                                    </div>
                                                )}
                                            </div>

                                            {decision !== 'pending' && (
                                                <div
                                                    role="status"
                                                    className={`mt-5 flex items-start gap-3 rounded-xl border p-4 ${
                                                        decision === 'accepted'
                                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                                            : 'border-rose-200 bg-rose-50 text-rose-800'
                                                    }`}
                                                >
                                                    <Icon
                                                        name={decision === 'accepted' ? 'check_circle' : 'cancel'}
                                                        className="text-[28px]"
                                                    />
                                                    <div>
                                                        <p className="text-xs font-bold uppercase">
                                                            Decision: Candidate {decision}
                                                        </p>
                                                        <p className="mt-1 text-sm">
                                                            Candidate has been {decision} for {jobTitle}.
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                        </section>
                                    )}
                                </>
                            )}

                            {action && (
                                <ConfirmationDialog
                                    title={
                                        action === 'complete'
                                            ? 'Complete Interview?'
                                            : action === 'accept'
                                                ? 'Accept Candidate?'
                                                : 'Reject Candidate?'
                                    }
                                    description={
                                        action === 'complete'
                                            ? 'Are you sure you want to mark this interview as completed? You can record a final hiring decision next.'
                                            : `Are you sure you want to ${action} ${candidateName} for ${jobTitle}? This decision is final.`
                                    }
                                    confirmLabel={
                                        action === 'complete'
                                            ? 'Confirm'
                                            : action === 'accept'
                                                ? 'Confirm Accept'
                                                : 'Confirm Reject'
                                    }
                                    danger={action === 'reject'}
                                    onCancel={() => setAction(null)}
                                    onConfirm={() => void handleConfirmAction()}
                                />
                            )}
                        </>
                    )}
                </main>
            </div>
        </div>
    );
}

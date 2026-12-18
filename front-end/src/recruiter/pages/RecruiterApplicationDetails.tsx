import { RecruiterPageHeading } from '../components/ui/RecruiterPageHeading';
import { ApplicationMessageLink } from '../../components/ui/ApplicationMessageLink';
import { AuthContext } from '../../context/AuthContext';
import { useContext, useEffect, useRef, useState } from 'react';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import { Icon } from '../../components/ui/Icon';
import { BackLink } from '../../components/ui/BackLink';
import { RecruiterLayout } from '../components/site/RecruiterLayout';
import {
  getApplicationCv,
  loadApplicationDetails,
  RECRUITER_HIRING_URL,
  updateApplicationStatus,
  type RecruiterApplicationDecision,
} from '../services/recruiterApplicationsService';
import type { RecruiterApplication } from '../types/recruiterApplication';

type Props = {
  jobId: number;
  applicationId: number;
};

type PageState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; application: RecruiterApplication };

const statusLabels = {
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under Review',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW: 'Interview',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
};

const cardClass = 'rounded-2xl border border-outline-variant/30 bg-white p-6 shadow-sm';

function formatCvSize(bytes: number) {
  const size = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

  if (bytes >= 1_000_000) return `${size.format(bytes / 1_000_000)} MB`;
  if (bytes >= 1_000) return `${size.format(bytes / 1_000)} KB`;
  return `${size.format(bytes)} B`;
}

export function RecruiterApplicationDetails({ jobId, applicationId }: Props) {
  const userId = useContext(AuthContext)?.session?.user.id.toLowerCase();
  const { request } = useAuthenticatedApi(RECRUITER_HIRING_URL);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [cvError, setCvError] = useState<string | null>(null);
  const [isLoadingCv, setIsLoadingCv] = useState(false);
  const rejectDialog = useRef<HTMLDialogElement>(null);
  const cvRequest = useRef<AbortController | null>(null);
  const [state, setState] = useState<PageState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    loadApplicationDetails(request, jobId, applicationId, controller.signal)
      .then(application => {
        if (!controller.signal.aborted) setState({ status: 'ready', application });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : 'Could not load the application.',
          });
        }
      });

    return () => {
      controller.abort();
      cvRequest.current?.abort();
    };
  }, [request, jobId, applicationId]);

  async function changeDecision(status: RecruiterApplicationDecision) {
    setIsSaving(true);
    setDecisionError(null);
    try {
      const decision = await updateApplicationStatus(request, applicationId, status);
      setState(current => current.status === 'ready'
        ? { status: 'ready', application: { ...current.application, ...decision } }
        : current);
    } catch (error) {
      setDecisionError(error instanceof Error ? error.message : 'Could not save the decision.');
    } finally {
      setIsSaving(false);
    }
  }

  async function openCv(download: boolean, filename: string) {
    const previewTab = download ? null : window.open('about:blank', '_blank');
    if (!download && !previewTab) {
      setCvError('Allow pop-ups for this site to view the CV in a new tab.');
      return;
    }
    if (previewTab) {
      previewTab.opener = null;
      previewTab.document.title = filename;
      previewTab.document.body.textContent = 'Loading CV…';
    }

    cvRequest.current?.abort();
    const controller = new AbortController();
    cvRequest.current = controller;
    setIsLoadingCv(true);
    setCvError(null);
    let previewOpened = false;
    try {
      const file = await getApplicationCv(request, applicationId, download, controller.signal);
      if (controller.signal.aborted || previewTab?.closed) return;
      const url = URL.createObjectURL(file);
      if (previewTab) {
        try {
          previewTab.location.replace(url);
          previewOpened = true;
        } catch (error) {
          URL.revokeObjectURL(url);
          throw error;
        }
        const cleanup = window.setInterval(() => {
          if (previewTab.closed) {
            URL.revokeObjectURL(url);
            window.clearInterval(cleanup);
          }
        }, 1_000);
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.hidden = true;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setCvError(error instanceof Error ? error.message : 'Could not open the CV.');
      }
    } finally {
      if (previewTab && !previewOpened) previewTab.close();
      if (!controller.signal.aborted) setIsLoadingCv(false);
    }
  }

  function renderDetails(application: RecruiterApplication) {
    const name = application.candidateName || (application.candidateId === null
      ? `Applicant #${application.id}` : `Candidate #${application.candidateId}`);
    const initials = application.candidateName?.trim().split(/\s+/).slice(0, 2).map(word => word.charAt(0)).join('').toUpperCase() || 'C';
    const currentStatus = application.status;
    const status = statusLabels[currentStatus];
    const badgeBackground = currentStatus === 'SHORTLISTED' ? 'bg-primary-container' : 'bg-secondary-container';
    const location = application.candidateLocation?.trim();
    const { cvSizeBytes } = application;
    const cvSize = cvSizeBytes === undefined ? null : formatCvSize(cvSizeBytes);
    const appliedDate = new Date(application.createdAt);
    const today = new Date();
    const applicationDay = Date.UTC(appliedDate.getFullYear(), appliedDate.getMonth(), appliedDate.getDate());
    const currentDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const daysFromToday = (applicationDay - currentDay) / 86_400_000;
    const appliedLabel = Number.isFinite(daysFromToday)
      ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(daysFromToday, 'day')
      : null;

    return (
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <section className={`${cardClass} flex flex-wrap items-center gap-4`}>
            <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-primary-container text-xl font-bold">
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-bold">{name}</h2>
              <p>Job #{jobId}</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-secondary">
                {location && (
                  <span className="inline-flex items-center gap-1">
                    <span aria-hidden="true"><Icon name="location_on" className="text-base" /></span>
                    {location}
                  </span>
                )}
                {appliedLabel && (
                  <time
                    dateTime={application.createdAt}
                    title={appliedDate.toLocaleDateString()}
                    className="inline-flex items-center gap-1"
                  >
                    <span aria-hidden="true"><Icon name="schedule" className="text-base" /></span>
                    Applied {appliedLabel}
                  </time>
                )}
              </div>
            </div>
            <span className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${badgeBackground}`}>
              <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
              {status}
            </span>
          </section>

          <section className={cardClass}>
            <h2 className="mb-3 text-lg font-semibold">Candidate CV</h2>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span
                  aria-hidden="true"
                  className="grid size-10 shrink-0 place-items-center rounded-xl bg-tertiary-container"
                >
                  <Icon name="description" />
                </span>
                <div className="min-w-0">
                  <p className="wrap-anywhere">{application.cvFilename ?? 'No CV available'}</p>
                  {cvSize && <p className="text-sm text-secondary">({cvSize})</p>}
                </div>
              </div>

              {application.cvFilename && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoadingCv}
                    onClick={() => void openCv(false, application.cvFilename ?? 'cv.pdf')}
                    className="inline-flex items-center gap-2 rounded-xl bg-surface-container px-4 py-2 text-sm hover:bg-surface-container-high disabled:opacity-50"
                  >
                    <Icon name="visibility" className="text-lg" />
                    View CV
                    <span className="sr-only"> (opens in a new tab)</span>
                  </button>
                  <button
                    type="button"
                    disabled={isLoadingCv}
                    onClick={() => void openCv(true, application.cvFilename ?? 'cv.pdf')}
                    className="inline-flex items-center gap-2 rounded-xl bg-surface-container px-4 py-2 text-sm hover:bg-surface-container-high disabled:opacity-50"
                  >
                    <Icon name="download" className="text-lg" />
                    Download
                  </button>
                </div>
              )}
            </div>
            {cvError && <p role="alert" className="mt-3 text-sm text-error">{cvError}</p>}

          </section>

          <section className={cardClass}>
            <h2 className="mb-2 text-lg font-semibold">Application Note</h2>
            <p className="whitespace-pre-wrap text-secondary">
              {application.applicationNote?.trim() || 'No application note provided.'}
            </p>
          </section>
        </div>

        <section className={cardClass}>
          <h2 className="text-lg font-bold">Application Decision</h2>
          <p className="mb-4 mt-1 text-sm text-secondary">
            Decide whether to move {name} forward in the hiring process.
          </p>

          <dl className="mb-4 flex items-center justify-between gap-4 rounded-xl border border-outline-variant/30 bg-surface px-4 py-3 text-sm">
            <dt className="text-secondary">Status</dt>
            <dd aria-live="polite" className="font-semibold">{status}</dd>
          </dl>

          {decisionError && <p role="alert" className="mb-4 text-sm text-error">{decisionError}</p>}

          {isSaving && <p role="status" className="mb-3 text-sm text-secondary">Saving decision…</p>}

          <div className="grid gap-2">
            {currentStatus === 'UNDER_REVIEW' && (
              <>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void changeDecision('SHORTLISTED')}
                  className="flex items-center justify-center gap-2 rounded-xl bg-primary-container px-4 py-3 font-semibold shadow-sm hover:bg-primary-fixed disabled:opacity-50"
                >
                  <Icon name="check_circle" className="text-xl" />
                  Shortlist Candidate
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => rejectDialog.current?.showModal()}
                  className="flex items-center justify-center gap-2 rounded-xl bg-surface-container-low px-4 py-3 text-error hover:bg-surface-container-high disabled:opacity-50"
                >
                  <Icon name="close" className="text-lg" />
                  Reject Candidate
                </button>
              </>
            )}

            {currentStatus === 'SHORTLISTED' && (!application.recruiterUserId || application.recruiterUserId === userId) && (
              <>
                <a
                  href={`/recruiter/interviews/new?jobId=${jobId}&applicationId=${applicationId}`}
                  className="flex items-center justify-center gap-2 rounded-xl bg-primary-container px-4 py-3 font-semibold shadow-sm hover:bg-primary-fixed"
                >
                  <Icon name="edit_calendar" className="text-xl" />
                  Schedule Interview
                </a>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => rejectDialog.current?.showModal()}
                  className="flex items-center justify-center gap-2 rounded-xl bg-surface-container-low px-4 py-3 text-error hover:bg-surface-container-high disabled:opacity-50"
                >
                  <Icon name="close" className="text-lg" />
                  Reject Candidate
                </button>
              </>
            )}

            {currentStatus === 'INTERVIEW' && (!application.recruiterUserId || application.recruiterUserId === userId) && (
              <a
                href={`/recruiter/interviews/new?jobId=${jobId}&applicationId=${applicationId}`}
                className="flex items-center justify-center gap-2 rounded-xl bg-primary-container px-4 py-3 font-semibold shadow-sm hover:bg-primary-fixed"
              >
                <Icon name="event_available" className="text-xl" />
                Manage Interview
              </a>
            )}

            {userId && application.recruiterUserId === userId && (
              <ApplicationMessageLink
                role="recruiter"
                applicationId={applicationId}
                status={currentStatus}
                fullWidth
              />
            )}
          </div>

          {(currentStatus === 'SHORTLISTED' || currentStatus === 'INTERVIEW')
            && Boolean(application.recruiterUserId && userId && application.recruiterUserId !== userId) && (
              <p className="text-sm text-secondary">
                This application is assigned to another recruiter in your company.
              </p>
            )}

          <dialog
            ref={rejectDialog}
            aria-labelledby="reject-title"
            aria-describedby="reject-description"
            className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-outline-variant/30 bg-white p-6 text-on-surface shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-error-container text-on-error-container">
              <Icon name="warning" className="text-xl" />
            </span>
            <h3 id="reject-title" className="mt-4 text-lg font-bold">Reject Candidate?</h3>
            <p id="reject-description" className="mt-2 text-sm leading-relaxed text-secondary">
              Are you sure you want to mark <strong>{name}</strong> as rejected?
              This will conclude review for this application.
            </p>

            <form method="dialog" className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="submit"
                className="rounded-xl bg-surface-container px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                onClick={() => void changeDecision('REJECTED')}
                className="rounded-xl bg-error px-4 py-2 text-sm font-semibold text-white"
              >
                Confirm Rejection
              </button>
            </form>
          </dialog>
        </section>
      </div>
    );
  }

  return (
    <RecruiterLayout formTitle="Application Details">
      <main className="w-full p-4 sm:p-8">
        <BackLink href={`/recruiter/jobs/${jobId}/applications`}>Back to Applicants</BackLink>
        <header className="mb-6 mt-3">
          <RecruiterPageHeading title="Application Details" description="Review the candidate’s submission and decide the next step." />
        </header>

        {state.status === 'loading' && <p role="status">Loading application…</p>}
        {state.status === 'error' && <p role="alert">{state.message}</p>}
        {state.status === 'ready' && renderDetails(state.application)}
      </main>
    </RecruiterLayout>
  );
}

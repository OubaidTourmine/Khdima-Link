import { BackLink } from '../../components/ui/BackLink';
import { candidateNavigationItems } from '../data/navigations';
import type { CandidateJobApplyProps, Job } from '../types/job';
import { Topbar } from '../../components/site/Topbar';
import { Sidebar } from '../../components/site/Sidebar';
import { useContext, useEffect, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { getSavedCvs, hasAppliedToJob, HIRING_BASE_URL, HiringRequestError, submitApplication, uploadCv } from '../services/applicationService';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import { getJobById } from '../services/jobsService';
import CvSelector from '../components/ui/CvSelector';
import { CvUploader } from '../components/ui/CvUploader';
import { UploadProgress } from '../../components/ui/UploadProgress';
import type { HiringCv } from '../types/application';

export default function CandidateJobApply({
  jobId,
}: CandidateJobApplyProps) {
  const userId = useContext(AuthContext)?.session?.user.id;
  const { request } = useAuthenticatedApi(HIRING_BASE_URL);
  const [job, setJob] = useState<Job | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submissionStatus, setSubmissionStatus] = useState<'idle' | 'submitting' | 'submitted' | 'duplicate'>('idle');
  const [submissionError, setSubmissionError] = useState('');
  const [note, setNote] = useState('');
  const [cvs, setCvs] = useState<HiringCv[]>([]);
  const [selectedCvId, setSelectedCvId] = useState<number | null>(null);
  const [isCvLoading, setIsCvLoading] = useState(true);
  const [cvLoadError, setCvLoadError] = useState('');
  const [cvLoadAttempt, setCvLoadAttempt] = useState(0);
  const [isApplicationCheckLoading, setIsApplicationCheckLoading] = useState(true);
  const [applicationCheckError, setApplicationCheckError] = useState('');
  const [applicationCheckAttempt, setApplicationCheckAttempt] = useState(0);
  const [progress, setProgress] = useState<number | null>(null);
  const isUploading = progress !== null;
  const [uploadError, setUploadError] = useState('');

  const selectedFileName = cvs.find((cv) => cv.id === selectedCvId)?.filename;
  const isSubmitting = submissionStatus === 'submitting';
  const isFinished = submissionStatus === 'submitted' || submissionStatus === 'duplicate';
  const cvControlsDisabled = !userId || isCvLoading || isApplicationCheckLoading || Boolean(applicationCheckError) || isUploading || isSubmitting || isFinished;

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();
    getSavedCvs(request, controller.signal)
      .then((savedCvs) => {
        if (controller.signal.aborted) return;
        setCvs(savedCvs);
        setSelectedCvId(savedCvs.find((cv) => cv.isDefault)?.id ?? null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setCvLoadError(error instanceof Error ? error.message : 'Could not load saved CVs.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsCvLoading(false);
      });

    return () => controller.abort();
  }, [userId, request, cvLoadAttempt]);

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();
    hasAppliedToJob(jobId, request, controller.signal)
      .then((alreadyApplied) => {
        if (!controller.signal.aborted && alreadyApplied) setSubmissionStatus('duplicate');
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setApplicationCheckError(error instanceof Error ? error.message : 'Could not check your application status.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsApplicationCheckLoading(false);
      });

    return () => controller.abort();
  }, [userId, jobId, request, applicationCheckAttempt]);

  useEffect(() => {
    let ignore = false;

    async function fetchJob() {
      setIsLoading(true);
      setLoadError(null);
      setJob(null);

      try {
        const data = await getJobById(jobId);

        if (!ignore) {
          setJob(data);
        }
      } catch (error) {
        if (!ignore) {
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Failed to load job'
          );
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    fetchJob();

    return () => {
      ignore = true;
    };
  }, [jobId]);

  if (isLoading) {
    return <p className="font-body-md">Loading application...</p>;
  }

  if (loadError) {
    return (
      <div className="font-body-md">
        <p className="text-red-500">{loadError}</p>
        <BackLink href="/candidate/jobs">Back to Jobs</BackLink>
      </div>
    );
  }

  if (!job) {
    return <p className="font-body-md">Job not found.</p>;
  }

  function retryCvLoad() {
    setCvLoadError('');
    setIsCvLoading(true);
    setCvLoadAttempt((attempt) => attempt + 1);
  }

  function retryApplicationCheck() {
    setApplicationCheckError('');
    setIsApplicationCheckLoading(true);
    setApplicationCheckAttempt((attempt) => attempt + 1);
  }

  async function handleNewCvUpload(file: File) {
    if (!userId || cvControlsDisabled) return;

    setUploadError('');
    setProgress(0);
    try {
      const cv = await uploadCv(file, request, setProgress);
      setCvs((current) => [...current.filter((saved) => saved.id !== cv.id), cv]);
      setSelectedCvId(cv.id);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Could not upload the CV.');
    } finally {
      setProgress(null);
    }
  }

  async function handleSubmit() {
    if (!userId || selectedCvId === null || cvControlsDisabled) return;

    setSubmissionError('');
    setSubmissionStatus('submitting');
    const applicationNote = note.trim();

    try {
      await submitApplication({ jobId, cvId: selectedCvId, applicationNote: applicationNote || undefined }, request);
      setSubmissionStatus('submitted');
    } catch (error) {
      if (error instanceof HiringRequestError && error.status === 409) {
        setSubmissionStatus('duplicate');
      } else {
        setSubmissionStatus('idle');
        setSubmissionError(error instanceof Error ? error.message : 'Could not submit the application.');
      }
    }
  }

  return (
    <div className="flex min-h-screen font-body-md">
      <Sidebar
        items={candidateNavigationItems}
        activePath="/candidate/jobs"
        navigationLabel="Candidate navigation"
      />

      <div className="min-w-0 flex-1">
        <Topbar pageTitle="Apply for a Job" workspaceTitle="Candidate Workspace" />

        {/* Centered page content */}
        <main className="w-full min-w-0 flex-1 wrap-anywhere p-4 sm:p-8">

          {/* Back to job details */}
          <BackLink href={`/candidate/jobs/${job.id}`}>Back to Job Details</BackLink>

          {/* Job information */}
          <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-slate-900 sm:text-4xl xl:text-5xl">
            Apply for {job.title}
          </h1>

          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className="font-semibold text-slate-900">
              {job.company}
            </span>

            <span>·</span>

            <span>{job.city}</span>

            <span>·</span>

            <span>{job.workMode}</span>
          </p>

          {/* Application card */}
          <section className="mt-5 rounded-2xl border border-slate-100 border-t-[5px] border-t-[#ebe69a] bg-white p-4 shadow-sm sm:p-10">

            {/* CV section */}
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-2xl font-bold text-slate-900">
                Your CV
              </h2>

              <span className="rounded bg-yellow-100 px-2 py-1 text-xs font-semibold text-yellow-800">
                REQUIRED
              </span>
            </div>

            <p className="mt-1 text-sm text-slate-500">
              Select an existing resume on file or upload a tailored
              version for this role.
            </p>

            {/* Saved CV selector */}
            {userId && isCvLoading && <p role="status" className="mt-3 text-sm">Loading saved CVs…</p>}
            {cvLoadError && (
              <div className="mt-3 text-sm">
                <p role="alert" className="text-red-600">{cvLoadError}</p>
                <button type="button" onClick={retryCvLoad} disabled={cvControlsDisabled} className="underline">
                  Retry loading CVs
                </button>
              </div>
            )}
            <CvSelector
              cvs={cvs}
              selectedCvId={selectedCvId}
              onSelect={setSelectedCvId}
              disabled={cvControlsDisabled}
            />

            <CvUploader onUpload={handleNewCvUpload} disabled={cvControlsDisabled} />
            {isUploading && <UploadProgress label="CV" percent={progress} />}
            {uploadError && <p role="alert" className="mt-3 text-sm text-red-600">{uploadError}</p>}

            {/* Application Note section */}
            <div className="mt-10">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-xl font-bold text-slate-900">
                  Application Note
                  <span className="ml-1 text-sm font-normal text-slate-500">
                    (Optional)
                  </span>
                </h2>

                <span className="text-xs font-medium text-slate-500">
                  {note.length} / 600
                </span>
              </div>

              <p className="mt-1 text-sm text-slate-500">
                Share anything relevant with the hiring team
                (e.g. portfolio links, leadership scope,
                why this role excites you).
              </p>

              <textarea
                id="applicationNote"
                name="applicationNote"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={isSubmitting || isFinished}
                maxLength={600}
                placeholder="Write a short message to the recruiter..."
                className="mt-4 min-h-36 w-full resize-y rounded-xl border-0 bg-[#f3f1ff] p-4 text-slate-900 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#c8c4ff]"
              />
            </div>



            {/* Selected CV confirmation bar */}
            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f3f1ff] px-4 py-4">
              <p className="min-w-0 break-all text-sm font-medium text-slate-900">
                {selectedFileName
                  ? `✓ ${selectedFileName} selected`
                  : 'Please select a CV'}
              </p>

              <div className="ml-auto flex shrink-0 items-center gap-2">
                <span className="text-xs text-slate-500">
                  {selectedFileName ? 'Ready to dispatch' : 'CV required'}
                </span>
                {selectedFileName && (
                  <button
                    type="button"
                    onClick={() => setSelectedCvId(null)}
                    disabled={cvControlsDisabled}
                    aria-label="Remove selected CV"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full text-lg leading-none text-slate-600 hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                )}
              </div>
            </div>

            {!userId && (
              <p className="mt-4 text-sm text-slate-600">
                <a href="/sign-in" className="font-semibold underline">Sign in</a> to submit an application.
              </p>
            )}
            {isApplicationCheckLoading && <p role="status" className="mt-4 text-sm text-slate-600">Checking whether you have already applied…</p>}
            {applicationCheckError && (
              <p role="alert" className="mt-4 text-sm text-red-600">
                {applicationCheckError}
                <button type="button" onClick={retryApplicationCheck} className="ml-2 font-semibold underline">Retry</button>
              </p>
            )}
            {submissionStatus === 'duplicate' && <p role="status" className="mt-4 text-sm text-slate-600">You have already applied to this job.</p>}
            {submissionError && <p role="alert" className="mt-4 text-sm text-red-600">{submissionError}</p>}
            {submissionStatus === 'submitted' && <p role="status" className="mt-4 font-semibold text-green-800">Application submitted.</p>}

            {/* Action buttons */}
            <div className="mt-8 flex items-center justify-end">
              {/* <BackLink href={`/candidate/jobs/${job.id}`}>Back to Job Details</BackLink> */}

              <button
                type="button"
                onClick={handleSubmit}
                disabled={selectedCvId === null || cvControlsDisabled}
                className="rounded-xl bg-[#efeb9c] px-6 py-3 font-bold text-slate-900 disabled:opacity-70"
              >
                {{ idle: 'Submit Application →', submitting: 'Submitting…', submitted: 'Submitted', duplicate: 'Already applied' }[submissionStatus]}
              </button>
            </div>

          </section>
        </main>
      </div>
    </div>
  );
}


import type { CandidateJobApplyProps, Job } from '../types/job';
import { Topbar } from '../components/candidate/Topbar';
import { Sidebar } from '../components/candidate/Sidebar';
import { useEffect, useState } from 'react';
import { getJobById } from '../services/jobsService';
import CvSelector from '../components/candidate/CvSelector';
import type { SavedCv } from '../types/application';
import { getSavedCvs, HiringRequestError, submitApplication, uploadCv } from '../services/applicationService';
import { CvUploader } from '../components/candidate/CvUploader';

export default function CandidateJobApply({
  jobId,
  accessToken,
}: CandidateJobApplyProps & { accessToken: string }) {
  const [job, setJob] = useState<Job | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [note, setNote] = useState('');
  const [cvs, setCvs] = useState<SavedCv[]>([]);
  const [selectedCvId, setSelectedCvId] = useState<number | null>(null);
  const [isCvLoading, setIsCvLoading] = useState(true);
  const [cvLoadError, setCvLoadError] = useState('');
  const [cvLoadAttempt, setCvLoadAttempt] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [submissionStatus, setSubmissionStatus] =
    useState<'idle' | 'submitting' | 'submitted' | 'duplicate'>('idle');
  const [submissionError, setSubmissionError] = useState('');

  const selectedFileName = cvs.find((cv) => cv.id === selectedCvId)?.filename;
  const isSubmitting = submissionStatus === 'submitting';
  const isFinished = submissionStatus === 'submitted' || submissionStatus === 'duplicate';

  useEffect(() => {
    const controller = new AbortController();

    getSavedCvs(accessToken, controller.signal)
      .then((savedCvs) => {
        if (controller.signal.aborted) return;
        setCvs(savedCvs);
        setSelectedCvId(savedCvs.find((cv) => cv.isDefault)?.id ?? null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setCvLoadError(error instanceof Error ? error.message : 'Could not load saved CVs.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsCvLoading(false);
      });

    return () => controller.abort();
  }, [accessToken, cvLoadAttempt]);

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
    return <p>Loading application...</p>;
  }

  if (loadError) {
    return (
      <div>
        <p className="text-red-500">{loadError}</p>
        <a href="/candidate/jobs">Return to jobs</a>
      </div>
    );
  }

  if (!job) {
    return <p>Job not found.</p>;
  }

  function retryCvLoad() {
    setCvLoadError('');
    setIsCvLoading(true);
    setCvLoadAttempt((attempt) => attempt + 1);
  }

  async function handleNewCvUpload(file: File) {
    if (isUploading || isCvLoading || isSubmitting || isFinished) return;
    setUploadError('');
    setIsUploading(true);
    try {
      const cv = await uploadCv(file, accessToken);
      setCvs((current) => [...current.filter((saved) => saved.id !== cv.id), cv]);
      setSelectedCvId(cv.id);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Could not upload the CV.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSubmit() {
    if (selectedCvId === null || isCvLoading || isUploading || isSubmitting || isFinished) return;

    setSubmissionError('');
    setSubmissionStatus('submitting');
    const applicationNote = note.trim();

    try {
      await submitApplication({
        jobId,
        cvId: selectedCvId,
        ...(applicationNote ? { applicationNote } : {}),
      }, accessToken);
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
    <div className="flex min-h-screen">
      <Sidebar />

      <div className="min-w-0 flex-1">
        <Topbar />

        {/* Centered page content */}
        <main className="mx-auto w-full max-w-[768px] px-4 pb-12 pt-6 sm:px-6">

          {/* Back to job details */}
          <a
            href={`/candidate/jobs/${job.id}`}
            className="text-sm font-medium text-slate-500 hover:text-slate-900"
          >
            ← Back to Job Details
          </a>

          {/* Job information */}
          <h1 className="mt-4 text-4xl font-bold leading-tight tracking-tight text-slate-900 sm:text-5xl">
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
          <section className="mt-5 overflow-hidden rounded-2xl border border-slate-100 border-t-[5px] border-t-[#ebe69a] bg-white p-6 shadow-sm sm:p-10">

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

            {isCvLoading && <p role="status" className="mt-4 text-sm">Loading saved CVs…</p>}
            {cvLoadError && (
              <div className="mt-4 text-sm">
                <p role="alert" className="text-red-600">{cvLoadError}</p>
                <button type="button" className="underline" onClick={retryCvLoad} disabled={isUploading || isSubmitting || isFinished}>
                  Retry CV list
                </button>
              </div>
            )}
            {!isCvLoading && !cvLoadError && cvs.length === 0 && (
              <p className="mt-4 text-sm">No saved CVs yet. Upload a PDF to continue.</p>
            )}

            <fieldset disabled={isSubmitting || isFinished} aria-label="Saved CVs">
              <CvSelector
                cvs={cvs}
                selectedCvId={selectedCvId}
                onSelect={setSelectedCvId}
              />
            </fieldset>

            <CvUploader
              disabled={isCvLoading || isUploading || isSubmitting || isFinished}
              onUpload={handleNewCvUpload}
            />
            {isUploading && <p role="status" className="mt-2 text-sm">Uploading CV…</p>}
            {uploadError && <p role="alert" className="mt-2 text-sm text-red-600">{uploadError}</p>}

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
                maxLength={600}
                placeholder="Write a short message to the recruiter..."
                className="mt-4 min-h-36 w-full resize-y rounded-xl border-0 bg-[#f3f1ff] p-4 text-slate-900 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#c8c4ff]"
              />
            </div>

            {/* Selected CV confirmation bar */}
            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f3f1ff] px-4 py-4">
              <p className="text-sm font-medium text-slate-900">
                {selectedFileName
                  ? `✓ ${selectedFileName} selected`
                  : 'Please select a CV'}
              </p>

              <span className="text-xs text-slate-500">
                {selectedFileName ? 'Ready to dispatch' : 'CV required'}
              </span>
            </div>

            {submissionError && <p role="alert" className="mt-4 text-sm text-red-600">{submissionError}</p>}
            {submissionStatus === 'submitted' && <p role="status" className="mt-4 font-semibold">Application submitted.</p>}
            {submissionStatus === 'duplicate' && <p role="status" className="mt-4 font-semibold">You already applied for this job.</p>}

            {/* Action buttons */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
              <a
                href={`/candidate/jobs/${job.id}`}
                className="rounded-xl bg-[#eeecff] px-5 py-3 font-semibold text-slate-900 transition hover:bg-[#dedbff]"
              >
                Back to Job Details
              </a>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={selectedCvId === null || isCvLoading || isUploading || isSubmitting || isFinished}
                className="rounded-xl bg-[#efeb9c] px-6 py-3 font-bold text-slate-900 disabled:opacity-70"
              >
                {isSubmitting ? 'Submitting…' : 'Submit Application →'}
              </button>
            </div>

          </section>
        </main>
      </div>
    </div>
  );
}

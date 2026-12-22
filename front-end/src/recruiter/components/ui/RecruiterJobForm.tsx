import { useState, type FormEvent } from 'react';
import { RecruiterPageHeading } from './RecruiterPageHeading';
import { Icon } from '../../../components/ui/Icon';
import { BackLink } from '../../../components/ui/BackLink';
import type { CreateRecruiterJobInput, RecruiterJobDetails, UpdateRecruiterJobInput } from '../../types/recruiterJob';
import { RecruiterLayout } from '../site/RecruiterLayout';
import { RecruiterJobAvatar } from './RecruiterJobAvatar';

const jobTypes = [
  { value: 'FULL_TIME', label: 'Full-time' },
  { value: 'PART_TIME', label: 'Part-time' },
  { value: 'CONTRACT', label: 'Contract' },
  { value: 'INTERNSHIP', label: 'Internship' },
] as const;

const workModes = [
  { value: 'REMOTE', label: 'Remote' },
  { value: 'HYBRID', label: 'Hybrid' },
  { value: 'ONSITE', label: 'On-site' },
] as const;

type RecruiterJobFormProps = { onCancel: () => void } & (
  | { job?: undefined; onSave: (input: CreateRecruiterJobInput) => Promise<void> }
  | { job: RecruiterJobDetails; onUpdate: (input: UpdateRecruiterJobInput) => Promise<void> }
);

const fieldClass = 'w-full rounded-xl border border-transparent bg-surface-container-low text-base font-normal text-on-surface outline-none placeholder:text-secondary focus:border-primary focus:ring-2 focus:ring-primary-container motion-safe:transition-colors sm:text-sm';
const leadingIconClass = 'pointer-events-none absolute inset-y-0 left-3 flex items-center text-secondary';

export function RecruiterJobForm(props: RecruiterJobFormProps) {
  const { job, onCancel } = props;
  const [description, setDescription] = useState(job?.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const wordCount = description.trim().split(/\s+/).filter(Boolean).length;
  const requiresJobType = !job || Boolean(job.jobType);
  const requiresResponsibilities = !job || job.responsibilities.length > 0;
  const requiresRequirements = !job || job.requirements.length > 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const fields = new FormData(event.currentTarget);
    const title = String(fields.get('title') ?? '').trim();
    const description = String(fields.get('description') ?? '').trim();
    const location = String(fields.get('location') ?? '').trim();
    const jobType = jobTypes.find(({ value }) => value === fields.get('jobType'))?.value;
    const workMode = workModes.find(({ value }) => value === fields.get('workMode'))?.value;
    const responsibilities = String(fields.get('responsibilities') ?? '')
      .split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const requirements = String(fields.get('requirements') ?? '')
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^(?:[-*]\s+|•\s*)/, ''))
      .filter(Boolean);

    if (
      !title || !description || !location || !workMode ||
      (requiresJobType && !jobType) ||
      (requiresResponsibilities && responsibilities.length === 0) ||
      (requiresRequirements && requirements.length === 0)
    ) {
      setError('Complete all required fields before saving.');
      return;
    }

    for (const items of [responsibilities, requirements]) {
      if (items.length > 100 || items.some(line => line.length > 500)) {
        setError('Use at most 100 lines per list and 500 characters per line.');
        return;
      }
    }

    setError('');
    setSaving(true);
    try {
      const fieldsToSave = { title, description, location, workMode };

      if (props.job) {
        await props.onUpdate({
          ...fieldsToSave,
          ...(jobType ? { jobType } : {}),
          ...(responsibilities.length > 0 ? { responsibilities } : {}),
          ...(requirements.length > 0 ? { requirements } : {}),
        });
      } else if (jobType) {
        await props.onSave({ ...fieldsToSave, jobType, responsibilities, requirements });
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : job ? 'Could not save changes.' : 'Could not save the draft.');
    } finally {
      setSaving(false);
    }
  }

  const formTitle = job ? 'Edit Job' : 'Create Job';

  return (
    <RecruiterLayout formTitle={formTitle}>
      <main className="flex min-w-0 flex-col items-start gap-6 p-4 sm:p-8">
        <BackLink onClick={onCancel} disabled={saving}>Back to Job Management</BackLink>
        <header className="group/job flex items-start gap-4">
          <RecruiterJobAvatar title={job?.title} />
          <div className="min-w-0">
            <RecruiterPageHeading title={formTitle} description="Enter the details of your job posting." />
          </div>
        </header>

        <form onSubmit={handleSubmit} className="w-full rounded-2xl bg-white p-4 shadow-sm sm:p-7">
          <fieldset disabled={saving} className="grid min-w-0 divide-y divide-surface-container">
            <section className="pb-6">
              <h2 className="text-xl font-bold text-on-surface">Basic Information</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-semibold">
                  <span>Job Title <span className="text-error" aria-hidden="true">*</span></span>
                  <span className="relative">
                    <span aria-hidden="true" className={leadingIconClass}><Icon name="badge" className="text-[20px]" /></span>
                    <input name="title" maxLength={200} required defaultValue={job?.title ?? ''} placeholder="e.g. Senior Frontend Engineer" className={fieldClass + ' h-12 pl-11 pr-4'} />
                  </span>
                </label>
                <label className="grid gap-1.5 text-sm font-semibold">
                  <span>Location <span className="text-error" aria-hidden="true">*</span></span>
                  <span className="relative">
                    <span aria-hidden="true" className={leadingIconClass}><Icon name="location_on" className="text-[20px]" /></span>
                    <input name="location" maxLength={200} required defaultValue={job?.location ?? ''} placeholder="e.g. Casablanca or Remote" className={fieldClass + ' h-12 pl-11 pr-4'} />
                  </span>
                </label>
                <label className="grid gap-1.5 text-sm font-semibold">
                  <span>Job Type {requiresJobType && <span className="text-error" aria-hidden="true">*</span>}</span>
                  <span className="relative">
                    <span aria-hidden="true" className={leadingIconClass}><Icon name="schedule" className="text-[20px]" /></span>
                    <select name="jobType" required={requiresJobType} defaultValue={job?.jobType ?? ''} className={fieldClass + ' h-12 pl-11 pr-4'}>
                      <option value="" disabled>Select job type</option>
                      {jobTypes.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </span>
                </label>
                <label className="grid gap-1.5 text-sm font-semibold">
                  <span>Work Mode <span className="text-error" aria-hidden="true">*</span></span>
                  <span className="relative">
                    <span aria-hidden="true" className={leadingIconClass}><Icon name="apartment" className="text-[20px]" /></span>
                    <select name="workMode" required defaultValue={job?.workMode ?? ''} className={fieldClass + ' h-12 pl-11 pr-4'}>
                      <option value="" disabled>Select work mode</option>
                      {workModes.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </span>
                </label>
              </div>
            </section>

            <section className="py-6">
              <h2 className="text-xl font-bold text-on-surface">Job Description</h2>
              <label className="mt-4 grid gap-1.5 text-sm font-semibold">
                <span>About the Job <span className="text-error" aria-hidden="true">*</span></span>
                <textarea name="description" maxLength={10000} required rows={4} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the position and what the candidate will do." className={fieldClass + ' resize-y p-3.5'} />
              </label>
              <p className="mt-1.5 text-right text-xs text-secondary">{wordCount} {wordCount === 1 ? 'word' : 'words'}</p>
            </section>

            <section className="py-6">
              <h2 className="text-xl font-bold text-on-surface">Key Responsibilities</h2>
              <label className="mt-4 grid gap-1.5 text-sm font-semibold">
                <span>Responsibilities {requiresResponsibilities && <span className="text-error" aria-hidden="true">*</span>}</span>
                <textarea name="responsibilities" required={requiresResponsibilities} defaultValue={job?.responsibilities.join('\n') ?? ''} rows={4} placeholder="Enter one responsibility per line." className={fieldClass + ' resize-y p-3.5'} />
              </label>
            </section>

            <section className="pt-6">
              <h2 className="text-xl font-bold text-on-surface">Requirements &amp; Qualifications</h2>
              <label className="mt-4 grid gap-1.5 text-sm font-semibold">
                <span>Requirements {requiresRequirements && <span className="text-error" aria-hidden="true">*</span>}</span>
                <textarea name="requirements" required={requiresRequirements} defaultValue={job?.requirements.join('\n') ?? ''} rows={4} placeholder="Enter one skill or qualification per line." className={fieldClass + ' resize-y p-3.5'} />
              </label>
            </section>
          </fieldset>

          {error && <p role="alert" className="mt-5 rounded-xl bg-error-container px-4 py-3 text-sm text-on-error-container">{error}</p>}

          <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
            <button type="button" onClick={onCancel} disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-surface-container px-5 py-2.5 text-sm font-bold text-on-surface hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-60 motion-safe:transition-colors">
              <span aria-hidden="true" className="flex shrink-0"><Icon name="close" className="text-[18px]" /></span>
              Cancel
            </button>
            <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-container px-5 py-2.5 text-sm font-bold text-on-surface hover:bg-primary-fixed-dim disabled:cursor-not-allowed disabled:opacity-60 motion-safe:transition-colors">
              <span aria-hidden="true"><Icon name="save" className="text-[18px]" /></span>
              {saving ? 'Saving…' : job ? 'Save Changes' : 'Save Draft'}
            </button>
          </div>
        </form>
      </main>
    </RecruiterLayout>
  );
}

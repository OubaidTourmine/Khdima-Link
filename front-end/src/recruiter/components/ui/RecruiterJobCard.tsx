import type { JobAction } from '../../services/recruiterJobsService';
import { Icon } from '../../../components/ui/Icon';
import type { RecruiterJob } from "../../types/recruiterJob";

import { RecruiterJobCardSummary } from './RecruiterJobCardSummary';

const workModes = {
    REMOTE: { label: 'Remote', icon: 'laptop' },
    HYBRID: { label: 'Hybrid', icon: 'home_work' },
    ONSITE: { label: 'On-site', icon: 'apartment' },
};

interface RecruiterJobCardProps {
  job: RecruiterJob;
  onEdit: (jobId: number) => void;
  onAction: (action: JobAction, jobId: number, title: string) => void;
  disabled: boolean;
  pending?: 'edit' | JobAction;
}

const actions = {
  publish: ['send', 'Publish Job', 'Publishing…'],
  close: ['block', 'Close Job', 'Closing…'],
  reopen: ['restart_alt', 'Reopen Job', 'Reopening…'],
  delete: ['delete', 'Delete Draft', 'Deleting…'],
} as const;

export function RecruiterJobCard({ job, onEdit, onAction, disabled, pending }: RecruiterJobCardProps) {
  function actionButton(action: JobAction) {
    const [icon, label, progress] = actions[action];
    const style = action === 'publish' || action === 'reopen'
      ? 'bg-primary-container hover:bg-primary-fixed-dim'
      : 'border border-outline-variant hover:bg-surface-container-low';
    return (
      <button
        type="button"
        onClick={() => onAction(action, job.id, job.title)}
        disabled={disabled}
        className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition-colors motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60 ${style} ${action === 'delete' ? 'text-error' : 'text-on-surface'}`}
      >
        <span aria-hidden="true" className="flex shrink-0"><Icon name={icon} className="text-[18px]" /></span>
        {pending === action ? progress : label}
      </button>
    );
  }

  const workMode = workModes[job.workMode];

  return (
    <li className="group/job flex flex-col justify-between gap-6 rounded-2xl bg-white p-6 shadow-sm transition-all duration-300 hover:shadow-md motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none sm:p-7 lg:flex-row lg:items-center">
      <RecruiterJobCardSummary job={job}>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="flex shrink-0"><Icon name="location_on" className="text-[18px]" /></span>
          {job.location}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="flex shrink-0"><Icon name={workMode.icon} className="text-[18px]" /></span>
          {workMode.label}
        </span>
      </RecruiterJobCardSummary>

      <div className="flex flex-wrap items-center gap-2 max-sm:[&>*]:grow max-sm:[&>*]:px-3 lg:max-w-[55%] lg:justify-end">
        {job.status !== 'CLOSED' && (
          <button
            type="button"
            onClick={() => onEdit(job.id)}
            disabled={disabled}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-on-surface transition-colors motion-reduce:transition-none bg-surface-container hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span aria-hidden="true" className="flex shrink-0"><Icon name="edit" className="text-[18px]" /></span>
            {pending === 'edit' ? 'Loading…' : 'Edit'}
          </button>
        )}

        {(job.status === 'PUBLISHED' || job.status === 'CLOSED') && (
          <a
            href="/recruiter/applications"
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-on-surface transition-colors motion-reduce:transition-none ${
              job.status === 'PUBLISHED'
                ? 'bg-primary-container hover:bg-primary-fixed-dim'
                : 'bg-surface-container hover:bg-surface-container-high'
            }`}
          >
            <span aria-hidden="true" className="flex shrink-0"><Icon name="group" className="text-[18px]" /></span>
            View Applications
          </a>
        )}

        {job.status === 'DRAFT' && actionButton('publish')}
        {job.status === 'DRAFT' && actionButton('delete')}
        {job.status === 'PUBLISHED' && actionButton('close')}
        {job.status === 'CLOSED' && actionButton('reopen')}
      </div>
    </li>
  );
}

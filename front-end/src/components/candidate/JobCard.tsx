import type { Job } from '../../types/job';

interface JobCardProps {
  job: Job;
}

export function JobCard({ job }: JobCardProps) {
  return (
    <article className="mb-4 rounded-2xl border border-outline-variant/50 bg-surface-container-lowest p-5">
      <h3 className="text-lg font-semibold">{job.title}</h3>
      <p className="mt-1 text-sm text-secondary">
        {job.company} — {job.city}
      </p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {job.skills.map((skill) => (
          <li
            key={skill}
            className="rounded-full bg-tertiary-fixed px-3 py-1 text-xs text-on-tertiary-fixed-variant"
          >
            {skill}
          </li>
        ))}
      </ul>
      <a
        href={`/candidate/jobs/${job.id}`}
        className="mt-4 rounded-lg border border-outline-variant px-4 py-2 text-sm font-semibold hover:bg-surface-container"
      >
        View details
      </a>
    </article>
  );
}

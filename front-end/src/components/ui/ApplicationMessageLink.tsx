import { Icon } from './Icon';

interface Props {
  role: 'candidate' | 'recruiter';
  applicationId: string | number;
  status: string;
  fullWidth?: boolean;
}

export function ApplicationMessageLink({ role, applicationId, status, fullWidth = false }: Props) {
  if (!['SHORTLISTED', 'INTERVIEW', 'ACCEPTED'].includes(status.toUpperCase())) return null;

  const sizeClass = fullWidth
    ? 'flex w-full px-4 py-3 font-semibold shadow-sm'
    : 'inline-flex px-5 py-2.5 text-sm font-bold';

  return (
    <a
      href={`/${role}/messages?applicationId=${applicationId}`}
      className={`${sizeClass} items-center justify-center gap-2 rounded-xl bg-inverse-surface text-inverse-on-surface hover:opacity-90`}
    >
      <Icon name="chat_bubble_outline" className={fullWidth ? 'text-xl' : 'text-lg'} />
      {role === 'candidate' ? 'Message Recruiter' : 'Message Candidate'}
    </a>
  );
}

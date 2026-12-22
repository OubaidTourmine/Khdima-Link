type NotificationTarget = {
  type: string;
  data?: Record<string, unknown> | null;
};

// Keep links working for older inbox entries as well as the current event names.
export function notificationKind(type: string) {
  if (type === 'COMPANY_INVITATION') return 'COMPANY_INVITATION_CREATED';
  if (type === 'MEMBER_REMOVED') return 'COMPANY_MEMBER_REMOVED';
  return type;
}

export function isApplicationOutcome(type: string) {
  return ['APPLICATION_SHORTLISTED', 'APPLICATION_ACCEPTED', 'APPLICATION_REJECTED'].includes(type);
}

function validId(value: unknown) {
  return (typeof value === 'string' || typeof value === 'number')
    && /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value));
}

export function notificationPath(item: NotificationTarget, role: string | undefined) {
  const { jobId, applicationId, interviewId, conversationId } = item.data ?? {};

  if (item.type === 'NEW_MESSAGE' && (role === 'CANDIDATE' || role === 'RECRUITER')) {
    const inbox = '/' + role.toLowerCase() + '/messages';
    // Communication sends the application ID as conversationId.
    return validId(conversationId) ? inbox + '?applicationId=' + conversationId : inbox;
  }

  if (role === 'RECRUITER' && notificationKind(item.type) === 'COMPANY_MEMBER_REMOVED') return '/recruiter/setup';

  if (role === 'RECRUITER' && notificationKind(item.type) === 'COMPANY_INVITATION_CREATED') {
    return '/recruiter/setup/invitations';
  }

  if (role === 'CANDIDATE' && isApplicationOutcome(item.type)) {
    return validId(applicationId) ? '/candidate/applications/' + applicationId : '/candidate/applications';
  }

  if (role === 'RECRUITER' && item.type === 'NEW_APPLICATION') {
    if (!validId(jobId)) return '/recruiter/applications';
    const applicants = '/recruiter/jobs/' + jobId + '/applications';
    return validId(applicationId) ? applicants + '/' + applicationId : applicants;
  }

  if (role === 'CANDIDATE' && (item.type === 'INTERVIEW_SCHEDULED' || item.type === 'INTERVIEW_UPDATED')) {
    return validId(interviewId) ? '/candidate/interviews/' + interviewId : '/candidate/interviews';
  }
}

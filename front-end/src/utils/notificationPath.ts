type NotificationTarget = {
  type: string;
  data?: Record<string, unknown> | null;
};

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

  if (role === 'RECRUITER' && item.type === 'NEW_APPLICATION') {
    if (!validId(jobId)) return '/recruiter/applications';
    const applicants = '/recruiter/jobs/' + jobId + '/applications';
    return validId(applicationId) ? applicants + '/' + applicationId : applicants;
  }

  if (role === 'CANDIDATE' && (item.type === 'INTERVIEW_SCHEDULED' || item.type === 'INTERVIEW_UPDATED')) {
    return validId(interviewId) ? '/candidate/interviews/' + interviewId : '/candidate/interviews';
  }
}

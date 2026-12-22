import { useEffect, useState } from 'react';
import { useLatestNotificationId } from '../../hooks/useNotifications';
import { isApplicationOutcome } from '../../utils/notificationPath';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import { getMyApplications, HIRING_BASE_URL } from '../services/applicationService';
import type { ApplicationRecord } from '../types/application';

export function useMyApplications(applicationId?: string) {
  const { request } = useAuthenticatedApi(HIRING_BASE_URL);
  const outcomeId = useLatestNotificationId(item => isApplicationOutcome(item.type)
    && (!applicationId || String(item.data?.applicationId) === applicationId));
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let controller: AbortController;
    async function load() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      try {
        const records = await getMyApplications(request, signal, applicationId);
        if (signal.aborted) return;
        setApplications(records);
        setError(null);
      } catch (cause) {
        if (!signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load applications.');
      } finally {
        if (!signal.aborted) setIsLoading(false);
      }
    }

    void load();
    window.addEventListener('focus', load);
    return () => {
      controller.abort();
      window.removeEventListener('focus', load);
    };
  }, [request, applicationId, attempt, outcomeId]);

  function retry() {
    setIsLoading(true);
    setAttempt(value => value + 1);
  }

  return { applications, error, isLoading, retry };
}

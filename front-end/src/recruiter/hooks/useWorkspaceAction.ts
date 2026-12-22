import { useRef, useState } from 'react';

export function useWorkspaceAction() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the workspace.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return { run, busy, error, clearError: () => setError('') };
}

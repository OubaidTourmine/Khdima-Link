import { useContext, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { deleteAccount } from '../../services/auth';
import { navigate } from '../../utils/navigation';
import { ConfirmationDialog } from '../ui/ConfirmationDialog';
import { Icon } from '../ui/Icon';

export function DeleteAccountPanel() {
    const auth = useContext(AuthContext);
    const [confirming, setConfirming] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState('');

    const user = auth?.session?.user;
    if (!user || (user.role !== 'CANDIDATE' && user.role !== 'RECRUITER')) return null;
    const recruiter = user.role === 'RECRUITER';

    async function confirmDeletion() {
        if (deleting || !auth?.session || auth.session.user.id !== user?.id) return;
        const version = auth.getSessionVersion();
        setConfirming(false);
        setDeleting(true);
        setError('');
        try {
            await deleteAccount(auth.session.accessToken);
            if (version !== auth.getSessionVersion()) return;
            auth.setSession(null);
            navigate('/sign-in', { replace: true });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not confirm account deletion.');
        } finally {
            setDeleting(false);
        }
    }

    return (
        <section aria-labelledby="delete-account-heading" className="rounded-2xl border border-outline-variant/35 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 id="delete-account-heading" className="text-xl font-bold tracking-tight">Delete Account</h2>
                    <p className="mt-1 text-sm text-secondary">{recruiter
                        ? 'Permanently delete your personal account and leave your recruiting team. Your company will remain active.'
                        : 'Permanently remove your candidate profile and lose access to your account.'}</p>
                </div>
                <button type="button" disabled={deleting} onClick={() => setConfirming(true)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-error/30 px-5 py-2 text-sm font-semibold text-error hover:bg-error-container/40 disabled:opacity-50">
                    <span aria-hidden="true"><Icon name="delete" className="text-lg" /></span>
                    {deleting ? 'Deleting…' : 'Delete Account'}
                </button>
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
            {confirming && (
                <ConfirmationDialog
                    title="Delete your account?"
                    description={`This will permanently delete your account (${user.email}) and sign you out.${recruiter ? " Your company will remain active." : ""} This cannot be undone.`}
                    confirmLabel="Delete Account"
                    danger
                    onCancel={() => setConfirming(false)}
                    onConfirm={confirmDeletion}
                />
            )}
        </section>
    );
}

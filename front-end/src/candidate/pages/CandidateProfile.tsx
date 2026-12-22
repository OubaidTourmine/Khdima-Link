import { useContext, useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Sidebar } from '../../components/site/Sidebar';
import { Topbar } from '../../components/site/Topbar';
import { BackLink } from '../../components/ui/BackLink';
import { ConfirmationDialog } from '../../components/ui/ConfirmationDialog';
import { UploadProgress } from '../../components/ui/UploadProgress';
import { Icon } from '../../components/ui/Icon';
import { AuthContext } from '../../context/AuthContext';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import type { AuthUser } from '../../types/auth';
import { jsonBody, requireSuccess } from '../../services/apiResponse';
import { DeleteAccountPanel } from '../../components/site/DeleteAccountPanel';
import { navigate } from '../../utils/navigation';
import { candidateNavigationItems } from '../data/navigations';
import { deleteCv, getSavedCvs, HIRING_BASE_URL, uploadCv } from '../services/applicationService';
import type { HiringCv } from '../types/application';

type ProfileDetails = {
    displayName: string;
    email: string;
    professionalTitle: string | null;
    location: string | null;
    phone: string | null;
    summary: string | null;
};

const panelClass = 'rounded-2xl border border-outline-variant/35 bg-white p-5 shadow-sm sm:p-7';
const fieldClass = 'w-full rounded-lg border border-outline-variant/40 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary';
const actionClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary-container px-4 py-2 text-sm font-semibold text-on-surface transition-colors hover:bg-primary-fixed-dim focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

function SectionHeading({ icon, label, id }: { icon: string; label: string; id: string }) {
    return (
        <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-container/55 text-primary">
                <Icon name={icon} className="text-[19px]" />
            </span>
            <h2 id={id} className="text-xl font-bold tracking-tight">{label}</h2>
        </div>
    );
}

function ProfileField({ icon, label, value }: { icon: string; label: string; value: string }) {
    return (
        <div className="flex min-w-0 items-start gap-3 rounded-xl border border-outline-variant/25 bg-surface-container-low p-4">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-primary shadow-sm">
                <Icon name={icon} className="text-[18px]" />
            </span>
            <div className="min-w-0">
                <dt className="text-xs font-semibold text-secondary">{label}</dt>
                <dd className="mt-1 wrap-anywhere text-sm font-semibold">{value || 'Not set'}</dd>
            </div>
        </div>
    );
}

function formatCvSize(bytes: number) {
    const formatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
    return bytes >= 1_000_000
        ? `${formatter.format(bytes / 1_000_000)} MB`
        : `${formatter.format(bytes / 1_000)} KB`;
}

function CandidateCvPanel() {
    const { request } = useAuthenticatedApi(HIRING_BASE_URL);
    const [cvs, setCvs] = useState<HiringCv[]>([]);
    const [loading, setLoading] = useState(true);
    const [progress, setProgress] = useState<number | null>(null);
    const uploading = progress !== null;
    const [pendingDelete, setPendingDelete] = useState<HiringCv | null>(null);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const busy = loading || uploading || deletingId !== null;
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');
    useEffect(() => {
        const controller = new AbortController();

        getSavedCvs(request, controller.signal)
            .then(files => {
                if (!controller.signal.aborted) setCvs(files);
            })
            .catch((cause: unknown) => {
                if (!controller.signal.aborted) {
                    setError(cause instanceof Error ? cause.message : 'Could not load saved CVs.');
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });

        return () => controller.abort();
    }, [request]);

    async function handleDelete() {
        if (!pendingDelete || busy) return;
        const { id } = pendingDelete;
        setPendingDelete(null);
        setDeletingId(id);
        setNotice('');
        setError('');
        try {
            await deleteCv(id, request);
            setCvs(files => files.filter(cv => cv.id !== id));
            setNotice('CV deleted.');
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not delete your CV.');
        } finally {
            setDeletingId(null);
        }
    }

    async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file || busy) return;

        setNotice('');
        setError('');
        if (!/\.pdf$/i.test(file.name) || file.size === 0 || file.size > 5 * 1024 * 1024) {
            setError('Choose a non-empty PDF file of 5 MB or less.');
            return;
        }

        setProgress(0);
        try {
            const cv = await uploadCv(file, request, setProgress);
            setCvs(files => [cv, ...files.filter(saved => saved.id !== cv.id)]);
            setNotice('CV uploaded. You can select it when applying for a job.');
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not upload your CV.');
        } finally {
            setProgress(null);
        }
    }

    return (
        <section aria-labelledby="candidate-cv-heading" className={panelClass}>
            <SectionHeading id="candidate-cv-heading" icon="description" label="My CV" />
            <p className="mt-2 text-sm text-secondary">Upload a PDF to use when applying for jobs.</p>
            {loading && <p role="status" className="mt-4 text-sm text-secondary">Loading saved CVs…</p>}
            {!loading && !error && cvs.length === 0 && (
                <p className="mt-4 rounded-xl border border-dashed border-outline-variant/50 bg-surface-container-low p-5 text-sm text-secondary">
                    You have no saved CVs.
                </p>
            )}
            {cvs.length > 0 && (
                <ul className="mt-4 space-y-2">
                    {cvs.map(cv => (
                        <li key={cv.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-outline-variant/25 bg-surface-container-low p-4">
                            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg bg-white text-primary shadow-sm">
                                <Icon name="description" className="text-[20px]" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="wrap-anywhere text-sm font-semibold">{cv.filename}</p>
                                <p className="mt-0.5 text-xs text-secondary">PDF document · {formatCvSize(cv.sizeBytes)}</p>
                            </div>
                            {cv.isDefault && <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-secondary">Default</span>}
                            <button
                                type="button"
                                aria-label={`Delete ${cv.filename}`}
                                disabled={busy}
                                onClick={() => setPendingDelete(cv)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg p-2 text-sm font-semibold text-error hover:bg-red-50 disabled:opacity-50"
                            >
                                <Icon name="delete" className="text-[20px]" />
                                <span className="hidden sm:inline">Delete</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
                <label className={`${actionClass} focus-within:ring-2 focus-within:ring-primary ${busy ? 'cursor-wait opacity-60' : 'cursor-pointer'}`}>
                    <span aria-hidden="true"><Icon name="upload_file" className="text-[18px]" /></span>
                    {uploading ? 'Uploading…' : 'Upload CV'}
                    <input type="file" accept=".pdf,application/pdf" onChange={handleUpload} disabled={busy} className="sr-only" />
                </label>
                <span className="text-xs text-secondary">PDF up to 5 MB</span>
            </div>
            {uploading && <UploadProgress label="CV" percent={progress} />}
            {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
            {(notice || deletingId !== null) && <p role="status" className="mt-3 text-sm text-primary">{deletingId !== null ? 'Deleting CV…' : notice}</p>}
            {pendingDelete && (
                <ConfirmationDialog
                    title="Delete CV?"
                    description={`Remove “${pendingDelete.filename}” from your saved CVs? Applications already submitted will keep their copy.`}
                    confirmLabel="Delete CV"
                    danger
                    onCancel={() => setPendingDelete(null)}
                    onConfirm={handleDelete}
                />
            )}
        </section>
    );
}

function ProfileAvatar({ name }: { name: string }) {
    const initials = name.split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
    return (
        <div aria-hidden="true" className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-primary-container text-3xl font-extrabold text-primary ring-4 ring-surface-container-low sm:size-24">
            {initials}
        </div>
    );
}

function EditCandidateProfile({ name, profile }: { name: string; profile: ProfileDetails }) {
    const { request } = useAuthenticatedApi();
    const [saveError, setSaveError] = useState('');
    const [saving, setSaving] = useState(false);

    async function saveProfile(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        setSaveError('');
        const fields = new FormData(event.currentTarget);
        const read = (key: string) => String(fields.get(key) ?? '').trim();
        try {
            await requireSuccess(await request('/candidates/me', jsonBody('PATCH', {
                displayName: read('displayName'), professionalTitle: read('headline'),
                phone: read('phone'), location: read('location'), summary: read('bio'),
            })));
        } catch (cause) {
            setSaveError(cause instanceof Error ? cause.message : 'Could not save your profile.');
            setSaving(false);
            return;
        }
        navigate('/candidate/profile', { replace: true });
    }

    return (
        <main className="flex w-full min-w-0 flex-1 flex-col gap-6 p-4 sm:p-8">
            <header>
                <BackLink href="/candidate/profile">Back to Profile</BackLink>
                <h1 className="mt-3 text-3xl font-extrabold tracking-tight">Edit Profile</h1>
                <p className="mt-2 text-sm text-secondary">Update your personal and professional information.</p>
            </header>

            <form onSubmit={saveProfile} className="grid gap-6">
                <section aria-labelledby="edit-personal-info" className={panelClass}>
                    <SectionHeading id="edit-personal-info" icon="badge" label="Personal Info" />
                    <div className="mt-6 grid gap-4 sm:grid-cols-2">
                        <label className="grid gap-1.5 text-sm font-semibold">
                            Display name
                            <input name="displayName" autoComplete="name" defaultValue={name} maxLength={100} required className={fieldClass} />
                        </label>
                        <label className="grid gap-1.5 text-sm font-semibold">
                            Professional title
                            <input name="headline" autoComplete="organization-title" defaultValue={profile.professionalTitle ?? ''} maxLength={100} className={fieldClass} />
                        </label>
                        <label className="grid gap-1.5 text-sm font-semibold">
                            Email address
                            <input type="email" value={profile.email} readOnly className={`${fieldClass} bg-surface-container-low text-secondary`} />
                        </label>
                        <label className="grid gap-1.5 text-sm font-semibold">
                            Phone number
                            <input name="phone" type="tel" autoComplete="tel" defaultValue={profile.phone ?? ''} maxLength={30} className={fieldClass} />
                        </label>
                        <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">
                            Location
                            <input name="location" defaultValue={profile.location ?? ''} maxLength={100} className={fieldClass} />
                        </label>
                        <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">
                            Professional summary
                            <textarea name="bio" defaultValue={profile.summary ?? ''} maxLength={2000} rows={4} className={fieldClass} />
                        </label>
                    </div>
                </section>

                {saveError && <p role="alert" className="text-sm text-error">{saveError}</p>}
                <footer className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex gap-2">
                        <a href="/candidate/profile" className="inline-flex min-h-10 items-center rounded-xl border border-outline-variant bg-white px-4 py-2 text-sm font-semibold hover:bg-surface-container-low">
                            Cancel
                        </a>
                        <button type="submit" disabled={saving} className={actionClass}>{saving ? 'Saving…' : 'Save Changes'}</button>
                    </div>
                </footer>
            </form>
        </main>
    );
}

function CandidateProfileContent({ user, editing }: { user: AuthUser; editing: boolean }) {
    const { request } = useAuthenticatedApi();
    const [profile, setProfile] = useState<ProfileDetails | null>(null);
    const [loadError, setLoadError] = useState('');
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        request('/candidates/me', { signal: controller.signal }).then(requireSuccess).then(r => r.json())
            .then(data => { if (!controller.signal.aborted) setProfile(data.profile); })
            .catch(cause => {
                if (!controller.signal.aborted) setLoadError(cause instanceof Error ? cause.message : 'Could not load profile.');
            });
        return () => controller.abort();
    }, [request, attempt]);
    const accountName = [user.firstName, user.lastName].filter(Boolean).join(' ') || 'Candidate';
    const name = profile?.displayName || accountName;

    return (
        <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
            <Sidebar items={candidateNavigationItems} activePath="/candidate/profile" navigationLabel="Candidate navigation" />
            <div className="flex min-w-0 flex-1 flex-col">
                <Topbar pageTitle={editing ? 'Edit Profile' : 'Profile'} workspaceTitle="Candidate Workspace" />
                {!profile ? <div className="p-8">{loadError ? <>
                    <p role="alert">{loadError}</p><button className={actionClass} onClick={() => { setLoadError(''); setAttempt(n => n + 1); }}>Retry</button>
                </> : <p role="status">Loading profile…</p>}</div>
                : editing ? <EditCandidateProfile name={name} profile={profile} /> : (
                <main className="flex w-full min-w-0 flex-1 flex-col gap-6 p-4 sm:p-8">
                    <header>
                        <h1 className="text-3xl font-extrabold tracking-tight">Profile</h1>
                        <p className="mt-1 text-sm text-secondary">View your personal and professional information.</p>
                    </header>

                    <section aria-labelledby="candidate-profile-name" className={panelClass}>
                        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                            <ProfileAvatar name={name} />
                            <div className="min-w-0 flex-1">
                                <h2 id="candidate-profile-name" className="wrap-anywhere text-xl font-bold tracking-tight">{name}</h2>
                                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                    {profile.professionalTitle && <p className="text-sm font-semibold text-primary">{profile.professionalTitle}</p>}
                                    {profile.location && (
                                        <p className="inline-flex items-center gap-1 text-sm text-secondary">
                                            <span aria-hidden="true"><Icon name="location_on" className="text-base" /></span>
                                            {profile.location}
                                        </p>
                                    )}
                                </div>
                                {profile.summary && <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed text-secondary">{profile.summary}</p>}
                            </div>
                            <div className="shrink-0 self-center">
                                <a href="/candidate/profile/edit" className={actionClass}>
                                    <span aria-hidden="true"><Icon name="edit" className="text-[18px]" /></span>
                                    Edit Profile
                                </a>
                            </div>
                        </div>
                    </section>

                    <div className="grid gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
                        <section aria-labelledby="candidate-personal-info" className={panelClass}>
                            <SectionHeading id="candidate-personal-info" icon="badge" label="Personal Info" />
                            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
                                <ProfileField icon="person" label="Full name" value={name} />
                                <ProfileField icon="mail" label="Email address" value={profile.email} />
                                <ProfileField icon="call" label="Phone number" value={profile.phone ?? ''} />
                                <ProfileField icon="home_pin" label="Current base" value={profile.location ?? ''} />
                            </dl>
                        </section>
                        <CandidateCvPanel />
                    </div>
                    <DeleteAccountPanel />
                </main>
                )}
            </div>
        </div>
    );
}

export function CandidateProfile({ editing = false }: { editing?: boolean }) {
    const user = useContext(AuthContext)?.session?.user;
    return user ? <CandidateProfileContent key={user.id} user={user} editing={editing} /> : null;
}

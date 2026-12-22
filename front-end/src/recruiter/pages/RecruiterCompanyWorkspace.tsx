import { useContext, useState, useEffect } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Sidebar } from '../../components/site/Sidebar';
import { Topbar } from '../../components/site/Topbar';
import { Icon } from '../../components/ui/Icon';
import { AuthContext } from '../../context/AuthContext';
import type { AuthUser } from '../../types/auth';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import { jsonBody, requireSuccess } from '../../services/apiResponse';
import { navigate } from '../../utils/navigation';
import { CompanyInitials, fieldStyle, primaryAction, secondaryAction, workspaceCard, WorkspaceError } from '../components/WorkspaceControls';
import { useWorkspaceAction } from '../hooks/useWorkspaceAction';
import { CompanyProfile, EditCompanyProfile } from '../components/CompanyProfile';
import { recruiterNavigationItems } from '../data/navigations';
import {
  loadWorkspace, redirectToRecruiterSetup, workspaceApi, recruiterCompanyEditPath, recruiterCompanyPath, recruiterSetupPath, recruiterTeamPath,
} from '../services/recruiterWorkspace';
import type { CompanyRole, Company, Member, Invitation } from '../services/recruiterWorkspace';
import { useLatestNotificationId } from '../../hooks/useNotifications';
import { notificationKind } from '../../utils/notificationPath';
import { companyInvitationsPath, RecruiterSetup } from './RecruiterSetup';

type Workspace = Awaited<ReturnType<typeof loadWorkspace>>;

function memberName(member: Member) {
  return [member.firstName, member.lastName].filter(Boolean).join(' ') || member.email || 'Team member';
}

function WorkspaceLayout({ title, path, children, editing = false }: {
  title: string; path: string; children: ReactNode; editing?: boolean;
}) {
  const breadcrumbs = path === recruiterCompanyPath ? (
    editing ? [{ label: 'Company Profile', href: recruiterCompanyPath }] : []
  ) : undefined;
  return (
    <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
      <Sidebar items={recruiterNavigationItems} activePath={path} navigationLabel="Recruiter navigation" />
      <div className="min-w-0 flex-1">
        <Topbar pageTitle={title} workspaceTitle="Recruiter Workspace" breadcrumbs={breadcrumbs} />
        <main className="w-full space-y-6 px-4 py-7 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

type TeamAction = { type: 'invite' } | { type: 'role' | 'remove'; member: Member };

function TeamManagement({ company, members, pending, reload, canManage }: {
  company: Company; canManage: boolean; members: Member[]; pending: Invitation[]; reload: () => void;
}) {
  const { request } = useAuthenticatedApi(workspaceApi);
  const [action, setAction] = useState<TeamAction | null>(null);
  const [notice, setNotice] = useState('');
  const { run, busy, error, clearError } = useWorkspaceAction();

  function memberPath(member: Member) {
    return `/companies/${company.id}/members/${encodeURIComponent(member.identityUserId)}`;
  }

  function choose(next: TeamAction | null) {
    clearError();
    setNotice('');
    setAction(next);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || !action) return;
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      if (action.type === 'invite') {
        await requireSuccess(await request('/companies/me/invitations', jsonBody('POST', { email: fields.get('email') })));
        setNotice('Invitation saved. Recruiters can review it in Company Invitations. New accounts must verify their email first.');
      } else if (action.type === 'role') {
        const role = fields.get('role');
        if (role !== 'OWNER' && role !== 'RECRUITER') throw new Error('Choose a team role.');
        await requireSuccess(await request(memberPath(action.member), { ...jsonBody('PATCH', { role }),
          headers: { 'Content-Type': 'application/json', 'If-Match': action.member.membershipTag } }));
        setNotice('Team role updated.');
      } else {
        await requireSuccess(await request(memberPath(action.member), { method: 'DELETE', headers: { 'If-Match': action.member.membershipTag } }));
        setNotice('Team member removed.');
      }
      setAction(null);
      reload();
    });
  }

  return (
    <WorkspaceLayout title="Team Management" path={recruiterTeamPath}>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Team Management</h1>
          <p className="mt-1 text-secondary">{canManage ? 'Manage' : 'View'} the recruiting team for {company.name}.</p>
        </div>
        {canManage && <button className={primaryAction} disabled={busy} type="button" onClick={() => choose({ type: 'invite' })}><Icon name="add" className="text-xl" /> Invite Recruiter</button>}
      </header>

      {notice && <p role="status" className="text-sm font-semibold text-primary">{notice}</p>}
      {canManage && action && (
        <form key={action.type === 'invite' ? 'invite' : action.type + action.member.identityUserId} onSubmit={submit} className={`${workspaceCard} grid gap-4 p-5 sm:p-6`}>
          <h2 className="text-xl font-bold">{action.type === 'invite' ? 'Invite Recruiter' : action.type === 'role' ? 'Change Team Role' : 'Remove Team Member'}</h2>
          {action.type === 'invite' ? (
            <label className="grid max-w-md gap-1.5 text-sm font-semibold">
              Recruiter account email
              <input autoFocus className={fieldStyle} type="email" name="email" required maxLength={254} disabled={busy} placeholder="recruiter@example.com" />
            </label>
          ) : action.type === 'role' ? (
            <label className="grid max-w-xs gap-1.5 text-sm font-semibold">
              Role for {memberName(action.member)}
              <select autoFocus name="role" defaultValue={action.member.role} disabled={busy} className={fieldStyle}>
                {(['OWNER', 'RECRUITER'] satisfies CompanyRole[]).map(role => <option key={role} value={role}>{role === 'OWNER' ? 'Owner' : 'Recruiter'}</option>)}
              </select>
            </label>
          ) : <p className="text-sm text-secondary">Remove <strong>{memberName(action.member)}</strong> from {company.name}?</p>}
          <WorkspaceError>{error}</WorkspaceError>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => choose(null)} className={secondaryAction} disabled={busy}>Cancel</button>
            <button className={action.type === 'remove' ? 'min-h-11 rounded-xl bg-error px-5 py-2 text-sm font-bold text-white disabled:opacity-50' : primaryAction} type="submit" disabled={busy}>
              {action.type === 'invite' ? 'Create Invitation' : action.type === 'role' ? 'Save Role' : 'Remove Member'}
            </button>
          </div>
        </form>
      )}
      <section aria-labelledby="team-members-title" className={`${workspaceCard} overflow-hidden`}>
        <header className="px-5 py-5 sm:px-6">
          <h2 id="team-members-title" className="text-2xl font-bold tracking-tight">Team Members</h2>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="bg-surface-container-low text-xs font-bold uppercase tracking-wide text-secondary">
              <tr>
                <th scope="col" className="px-5 py-3">Member</th>
                <th scope="col" className="px-5 py-3">Email</th>
                <th scope="col" className="px-5 py-3">Role</th>
                <th scope="col" className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member, index) => {
                const isSelf = member.isCurrentUser;
                return (
                  <tr key={member.identityUserId} className="border-t border-outline-variant/25 transition-colors hover:bg-surface/60">
                    <th scope="row" className="px-5 py-3 font-bold">
                      <span className="flex items-center gap-3">
                        <CompanyInitials name={memberName(member)} className={`size-10 rounded-full ${isSelf ? 'bg-primary-container' : index % 2 ? 'bg-on-surface text-white' : 'bg-surface-container'}`} />
                        <span className="wrap-anywhere">{memberName(member)}{isSelf && ' (You)'}</span>
                      </span>
                    </th>
                    <td className="max-w-64 wrap-anywhere px-5 py-3 text-secondary">{member.email || 'Unavailable'}</td>
                    <td className="px-5 py-3">
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${member.role === 'OWNER' ? 'bg-on-surface text-white' : 'bg-surface-container text-on-surface'}`}>{member.role === 'OWNER' ? 'Owner' : 'Recruiter'}</span>
                    </td>
                    <td className="px-5 py-3">
                        <div className="flex justify-end gap-2 whitespace-nowrap">
                          {isSelf || member.isProtected ? <span className="inline-flex items-center gap-2 text-secondary"><Icon name="lock" className="text-base" /> Protected</span> : (
                            <>
                              <button type="button" className={secondaryAction} disabled={busy} onClick={() => choose({ type: 'role', member })}>Change Role</button>
                              <button type="button" className="rounded-xl px-3 py-2 font-bold text-error transition-colors hover:bg-error-container/40 disabled:opacity-50" disabled={busy} onClick={() => choose({ type: 'remove', member })}>Remove</button>
                            </>
                          )}
                        </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {canManage && pending.length > 0 && (
        <section aria-labelledby="pending-invitations-title" className={`${workspaceCard} p-5 sm:p-6`}>
          <h2 id="pending-invitations-title" className="text-xl font-bold">Pending Invitations</h2>
          <ul className="mt-3 divide-y divide-outline-variant/25 text-sm text-secondary">
            {pending.map(invitation => <li className="wrap-anywhere py-2" key={invitation.id}>Pending · Expires {new Date(invitation.expiresAt).toLocaleDateString()}</li>)}
          </ul>
        </section>
      )}
    </WorkspaceLayout>
  );
}

export function RecruiterCompanyWorkspace({ path, missingCompanyFor }: { path: string; missingCompanyFor?: string }) {
  const user = useContext(AuthContext)?.session?.user;
  if (user && path === recruiterSetupPath && missingCompanyFor === user.id) {
    return <RecruiterSetup path={path} user={user} invitations={[]} reload={() => navigate(path, { replace: true })} />;
  }
  return user ? <WorkspacePage key={user.id + path} path={path} user={user} /> : null;
}

function WorkspacePage({ path, user }: { path: string; user: AuthUser }) {
  const { request } = useAuthenticatedApi(workspaceApi);
  const updateId = useLatestNotificationId(item => {
    const kind = notificationKind(item.type);
    if (path === companyInvitationsPath) return kind === 'COMPANY_INVITATION_CREATED';
    return !path.startsWith(recruiterSetupPath) && kind === 'COMPANY_MEMBER_REMOVED';
  });
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    loadWorkspace(request, path, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (data.company && path.startsWith(recruiterSetupPath)) {
        navigate('/recruiter/jobs', { replace: true });
      } else if (!data.company && !path.startsWith(recruiterSetupPath)) {
        redirectToRecruiterSetup(user.id);
      } else {
        setError('');
        setWorkspace(data);
      }
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load workspace.');
    });
    return () => controller.abort();
  }, [request, path, revision, user.id, updateId]);

  if (error) return <main className="p-8"><WorkspaceError>{error}</WorkspaceError><button className={secondaryAction} onClick={reload}>Retry</button></main>;
  if (!workspace) return <p role="status" className="p-8">Loading workspace…</p>;
  const { company, membershipTag, canManage, invitations } = workspace;
  const members = workspace.members.length > 0 ? workspace.members : [{
    identityUserId: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email,
    role: 'RECRUITER' as const, membershipTag: '', isCurrentUser: true, isProtected: false,
  }];
  if (!company) return <RecruiterSetup path={path} user={user} invitations={invitations} reload={reload} />;
  if (path === recruiterTeamPath) {
    return <TeamManagement canManage={canManage} company={company} members={members} pending={invitations} reload={reload} />;
  }
  const editing = path === recruiterCompanyEditPath && canManage;
  return (
    <WorkspaceLayout title={editing ? 'Edit Company Profile' : 'Company Profile'} path={recruiterCompanyPath} editing={editing}>
      {editing ? <EditCompanyProfile company={company} membershipTag={membershipTag} /> : <CompanyProfile company={company} canEdit={canManage} />}
    </WorkspaceLayout>
  );
}

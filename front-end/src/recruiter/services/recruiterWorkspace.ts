import type { AuthenticatedRequest } from '../../services/apiClient';
import { requireSuccess } from '../../services/apiResponse';
import { JOBS_BASE_URL } from './recruiterJobsService';

export const workspaceApi = JOBS_BASE_URL + '/api/company-jobs';
export const recruiterSetupPath = '/recruiter/setup';

export function redirectToRecruiterSetup(userId: string) {
  window.history.replaceState(null, '', recruiterSetupPath);
  // Pass the lookup result only to this navigation, never to reloads or history entries.
  window.dispatchEvent(new PopStateEvent('popstate', { state: { missingCompanyFor: userId } }));
}
export const recruiterCompanyPath = '/recruiter/company';
export const recruiterCompanyEditPath = '/recruiter/company/edit';
export const recruiterTeamPath = '/recruiter/team';
export const companySizes = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001-5000', '5001-10000', '10001+'];

export type CompanyRole = 'OWNER' | 'RECRUITER';
export type Company = {
  id: number; name: string; description: string; industry: string; companySize: string;
  city: string; country: string; contactEmail: string | null; website: string | null; logoUrl: string | null;
};
export type Member = {
  identityUserId: string; firstName: string | null; lastName: string | null; email: string | null;
  role: CompanyRole; membershipTag: string; isCurrentUser: boolean; isProtected: boolean;
};
export type Invitation = { id: string; companyName: string; expiresAt: string };
type Workspace = {
  company: Company | null; membershipTag: string | null; canManage: boolean; members: Member[]; invitations: Invitation[];
};

export async function loadWorkspace(request: AuthenticatedRequest, path: string, signal: AbortSignal): Promise<Workspace> {
  const response = await request('/companies/me', { signal });
  const workspace: Workspace = { company: null, membershipTag: null, canManage: false, members: [], invitations: [] };
  await requireSuccess(response);
  const { company, membership } = await response.json();
  if (company === null) {
    if (path === '/recruiter/setup/invitations') {
      const invites = await requireSuccess(await request('/invitations/me?status=PENDING', { signal }));
      workspace.invitations = (await invites.json()).invitations;
    }
    return workspace;
  }
  workspace.company = company;
  workspace.membershipTag = response.headers.get('Membership-ETag');
  workspace.canManage = membership.role === 'OWNER';
  if (path === recruiterTeamPath) {
    const response = await request(`/companies/${company.id}/members`, { signal });
    if (response.status === 403 && !workspace.canManage) {
      workspace.members = [];
    } else {
      await requireSuccess(response);
      workspace.members = (await response.json()).members;
    }
    if (workspace.canManage) {
      const invites = await requireSuccess(await request('/companies/me/invitations?status=PENDING', { signal }));
      workspace.invitations = (await invites.json()).invitations;
    }
  }
  return workspace;
}

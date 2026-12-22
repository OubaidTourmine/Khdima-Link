import type { FormEvent, ReactNode } from 'react';
import { Logo } from '../../components/ui/Logo';
import { BackLink } from '../../components/ui/BackLink';
import { RecruiterPageHeading } from '../components/ui/RecruiterPageHeading';
import { Icon } from '../../components/ui/Icon';
import { ProfileMenu } from '../../components/site/ProfileMenu';
import { NotificationsMenu } from '../../components/site/NotificationsMenu';
import type { AuthUser } from '../../types/auth';
import { navigate } from '../../utils/navigation';
import { CompanyField, CompanyInitials, fieldStyle, primaryAction, secondaryAction, workspaceCard, WorkspaceError } from '../components/WorkspaceControls';
import { companyIndustries } from '../data/companyIndustries';
import { useWorkspaceAction } from '../hooks/useWorkspaceAction';
import {
  companySizes, recruiterCompanyPath, recruiterSetupPath, workspaceApi,
} from '../services/recruiterWorkspace';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import { jsonBody, requireSuccess } from '../../services/apiResponse';
import type { Invitation } from '../services/recruiterWorkspace';

export const createCompanyPath = '/recruiter/setup/create-company';
export const companyInvitationsPath = '/recruiter/setup/invitations';


function SetupHeading({ title, description }: { title: string; description: string }) {
  return (
    <header className="mb-6">
      <div className="mb-4">
        <BackLink href={recruiterSetupPath}>Back to Recruiter Setup</BackLink>
      </div>
      <RecruiterPageHeading title={title} description={description} />
    </header>
  );
}

function SetupOptions() {
  return (
    <>
      <header className="mb-6">
        <RecruiterPageHeading
          title="Recruiter Account Setup"
          description="Create a company or join a team that invited you."
        />
      </header>
      <div className="grid gap-5 md:grid-cols-2 sm:gap-6">
        <SetupOption icon="business" title="Create a Company" role="Owner"
          description="Build your company profile, invite recruiters and publish your first job."
          href={createCompanyPath} label="Create Company" primary />
        <SetupOption icon="group_add" title="Join a Company" role="Recruiter"
          description="Accept an invitation to start hiring with an existing team."
          href={companyInvitationsPath} label="Check Invitations" />
      </div>
    </>
  );
}

function SetupOption({ icon, title, role, description, href, label, primary = false }: {
  icon: string; title: string; role: string; description: string; href: string; label: string; primary?: boolean;
}) {
  return (
    <section className={`${workspaceCard} flex min-w-0 flex-col p-5 transition-shadow hover:shadow-md sm:p-8`}>
      <div className="flex items-center justify-between gap-3">
        <span aria-hidden="true" className={`grid size-12 place-items-center rounded-xl ${primary ? 'bg-primary-container' : 'bg-inverse-surface text-white'}`}>
          <Icon name={icon} className="text-2xl" />
        </span>
        <span className="rounded-full bg-surface-container-low px-3 py-1 text-xs font-semibold">{role}</span>
      </div>
      <h2 className="mt-5 text-xl font-bold tracking-tight">{title}</h2>
      <p className="mt-1.5 flex-1 text-body-md text-secondary">{description}</p>
      <div className="mt-6 border-t border-outline-variant/30 pt-5">
        <a href={href} className={`w-full sm:w-auto ${primary ? primaryAction : secondaryAction}`}>
          {label}
          <span aria-hidden="true" className="flex"><Icon name="arrow_forward" className="text-base" /></span>
        </a>
      </div>
    </section>
  );
}

function CreateCompany() {
  const { request } = useAuthenticatedApi(workspaceApi);
  const { run, busy, error } = useWorkspaceAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? '').trim();
    void run(async () => {
      const name = read('name');
      const website = read('website');
      if (!name) throw new Error('Enter a company name.');
      if (website && !/^https?:\/\//i.test(website)) throw new Error('Use a website address that starts with https:// or http://.');
      await requireSuccess(await request('/companies', jsonBody('POST', {
        name, industry: read('industry'), companySize: read('size'), city: read('city'), country: read('country'),
        contactEmail: read('email') || null, description: read('about'), ...(website && { website }),
      })));
      navigate(recruiterCompanyPath, { replace: true });
    });
  }

  return (
    <>
      <SetupHeading title="Create Company" description="Set up your company profile. Fields marked * are required." />
      <form onSubmit={submit} className="space-y-6">
        <fieldset disabled={busy} className="grid min-w-0 gap-5 sm:gap-6 lg:grid-cols-2">
          <CompanySection title="Company Details" icon="business">
            <CompanyField label="Company Name *" full>
              <input className={fieldStyle} name="name" placeholder="Enter company name" autoComplete="organization" required maxLength={120} />
            </CompanyField>
            <CompanyField label="Industry *">
              <select className={fieldStyle} name="industry" required defaultValue="">
                <option value="">Select industry</option>
                {companyIndustries.map(industry => <option key={industry}>{industry}</option>)}
              </select>
            </CompanyField>
            <CompanyField label="Company Size *">
              <select required name="size" className={fieldStyle} defaultValue="">
                <option value="">Select company size</option>
                {companySizes.map(size => <option key={size}>{size}</option>)}
              </select>
            </CompanyField>
            <CompanyField label="About the Company *" full>
              <textarea className={`${fieldStyle} resize-y py-3`} name="about" required placeholder="Briefly describe your company" rows={4} maxLength={1500} />
            </CompanyField>
          </CompanySection>
          <CompanySection title="Location & Contact" icon="location_on">
            <CompanyField label="City *">
              <input required className={fieldStyle} name="city" placeholder="Enter city" maxLength={100} />
            </CompanyField>
            <CompanyField label="Country *">
              <input required className={fieldStyle} name="country" placeholder="Enter country" maxLength={100} />
            </CompanyField>
            <CompanyField label="Company Email" full>
              <input className={fieldStyle} name="email" type="email" placeholder="company@example.com" maxLength={254} />
            </CompanyField>
            <CompanyField label="Company Website" full>
              <input className={fieldStyle} name="website" type="url" placeholder="https://example.com" maxLength={300} />
            </CompanyField>
          </CompanySection>
        </fieldset>
        <WorkspaceError>{error}</WorkspaceError>
        <footer className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
          <a className={secondaryAction} href={recruiterSetupPath}>Cancel</a>
          <button className={primaryAction} disabled={busy} type="submit">
            <span aria-hidden="true" className="flex"><Icon name="add_business" className="text-lg" /></span>
            {busy ? 'Creating...' : 'Create Company'}
          </button>
        </footer>
      </form>
    </>
  );
}

function CompanySection({ title, icon, children }: { title: string; icon: string; children: ReactNode }) {
  return (
    <section className={`${workspaceCard} min-w-0 p-5 sm:p-7`}>
      <h2 className="flex items-center gap-3 border-b border-outline-variant/30 pb-4 text-xl font-bold tracking-tight">
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-container-low">
          <Icon name={icon} className="text-xl" />
        </span>
        {title}
      </h2>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Invitations({ user, invitations, reload }: InviteProps) {
  const { request } = useAuthenticatedApi(workspaceApi);
  const { run, busy, error } = useWorkspaceAction();

  function respond(id: string, accept: boolean) {
    void run(async () => {
      await requireSuccess(await request(`/invitations/${encodeURIComponent(id)}/${accept ? 'accept' : 'decline'}`, { method: 'PATCH' }));
      if (!accept) reload();
      if (accept) navigate('/recruiter/jobs', { replace: true });
    });
  }

  return (
    <>
      <SetupHeading title="Company Invitations" description="Review invitations sent to your recruiter account." />
      <section className={`${workspaceCard} p-5 sm:p-7`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/30 pb-4">
          <h2 className="flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight">
            Pending Invitations
            <span className="rounded-full bg-primary-container px-2.5 py-1 text-xs font-bold">{invitations.length}</span>
          </h2>
          <p className="flex min-w-0 items-center gap-2 text-sm text-secondary">
            <span aria-hidden="true" className="flex"><Icon name="mail" className="text-lg" /></span>
            <span className="wrap-anywhere">{user.email}</span>
          </p>
        </div>
        <WorkspaceError>{error}</WorkspaceError>
        {invitations.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-10 text-center sm:py-16">
            <span aria-hidden="true" className="grid size-14 place-items-center rounded-2xl bg-surface-container-low">
              <Icon name="drafts" className="text-3xl" />
            </span>
            <h3 className="text-lg font-bold">No pending invitations</h3>
            <p className="max-w-md text-sm leading-6 text-secondary">
              Ask your company owner to send an invitation to the email address above.
            </p>
            <button type="button" className={`${secondaryAction} mt-2`} onClick={reload}>
              <span aria-hidden="true" className="flex"><Icon name="refresh" className="text-lg" /></span>
              Refresh
            </button>
          </div>
        )}
        <div className="divide-y divide-outline-variant/30">
          {invitations.map(invitation => (
            <article key={invitation.id} className="flex flex-col gap-5 pt-5 pb-5 last:pb-0 md:flex-row md:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <CompanyInitials name={invitation.companyName} className="size-12 shrink-0 rounded-xl bg-inverse-surface text-white" />
                <div className="min-w-0">
                  <h3 className="wrap-anywhere text-lg font-bold tracking-tight">{invitation.companyName}</h3>
                  <p className="mt-1 text-sm text-secondary">Invited as <strong className="text-on-surface">Recruiter</strong></p>
                </div>
              </div>
              <div className="flex flex-col-reverse gap-3 sm:flex-row md:shrink-0">
                <button className={secondaryAction} type="button" disabled={busy} onClick={() => respond(invitation.id, false)}>
                  <span aria-hidden="true" className="flex"><Icon name="close" className="text-base" /></span>
                  Decline
                </button>
                <button className={primaryAction} type="button" disabled={busy} onClick={() => respond(invitation.id, true)}>
                  <span aria-hidden="true" className="flex"><Icon name="check" className="text-base" /></span>
                  Accept Invitation
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

type InviteProps = { user: AuthUser; invitations: Invitation[]; reload: () => void };

export function RecruiterSetup({ path, ...props }: { path: string } & InviteProps) {
  return (
    <div className="min-h-screen bg-surface font-body-md text-on-surface">
      <header className="sticky top-0 z-20 flex min-h-16 items-center gap-4 border-b border-outline-variant/30 bg-white px-4 py-3 sm:px-8">
        <Logo compactOnMobile />
        <div className="flex-1 border-l border-outline-variant/50 pl-4 text-sm font-bold">Recruiter Setup</div>
        <NotificationsMenu />
        <ProfileMenu />
      </header>
      <main className="w-full p-4 sm:p-8">
        {path === createCompanyPath ? <CreateCompany />
          : path === companyInvitationsPath ? <Invitations {...props} />
          : <SetupOptions />}
      </main>
    </div>
  );
}

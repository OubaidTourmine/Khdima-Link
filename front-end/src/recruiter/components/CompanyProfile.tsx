import { useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { JOBS_BASE_URL } from '../services/recruiterJobsService';
import { Icon } from '../../components/ui/Icon';
import { BackLink } from '../../components/ui/BackLink';
import { UploadProgress } from '../../components/ui/UploadProgress';
import { RecruiterPageHeading } from './ui/RecruiterPageHeading';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import { jsonBody, requireSuccess } from '../../services/apiResponse';
import { navigate } from '../../utils/navigation';
import {
  recruiterCompanyEditPath, recruiterCompanyPath, recruiterSetupPath, recruiterTeamPath, workspaceApi, companySizes,
} from '../services/recruiterWorkspace';
import type { Company } from '../services/recruiterWorkspace';
import {
  CompanyField, CompanyInitials, fieldStyle, primaryAction, secondaryAction,
  workspaceCard, WorkspaceError,
} from './WorkspaceControls';
import { companyIndustries } from '../data/companyIndustries';
import { useWorkspaceAction } from '../hooks/useWorkspaceAction';

const companyCard = `${workspaceCard} p-5 sm:p-8`;

function companyWebsite(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

function CompanyLogo({ name, logoUrl }: Pick<Company, 'name' | 'logoUrl'>) {
  const frame = 'size-20 shrink-0 rounded-2xl bg-primary-container ring-1 ring-outline-variant/20 shadow-sm';
  if (logoUrl) {
    return <img src={JOBS_BASE_URL + logoUrl} alt={`${name} logo`} className={`${frame} bg-white object-contain`} />;
  }
  return <CompanyInitials name={name} className={`${frame} text-2xl!`} />;
}

export function CompanyFact({ icon, label, children }: { icon: string; label: string; children?: ReactNode }) {
  return (
    <div className="relative min-w-0 pl-12">
      <dt className="text-xs font-semibold text-secondary">
        <span aria-hidden="true" className="absolute left-0 top-0 grid size-9 place-items-center rounded-xl bg-surface-container-low text-on-surface">
          <Icon name={icon} className="text-[18px]" />
        </span>
        {label}
      </dt>
      <dd className="mt-1 wrap-anywhere text-sm font-semibold">{children || <span className="font-normal text-secondary">Not provided</span>}</dd>
    </div>
  );
}

export function CompanyProfile({ company, canEdit }: { company: Company; canEdit: boolean }) {
  return (
    <>
      <RecruiterPageHeading title="Company Profile" description="View your company information." />
      <CompanyDetails company={company} canEdit={canEdit} />
      <a href={recruiterTeamPath} className={`${secondaryAction} lg:hidden`}>Team Management</a>
    </>
  );
}

export function CompanyDetails({ company, canEdit = false }: { company: Omit<Company, 'contactEmail'> & { contactEmail?: string | null }; canEdit?: boolean }) {
  const website = companyWebsite(company.website ?? '');
  const about = company.description?.trim();
  const location = [company.city, company.country].filter(Boolean).join(', ');
  return (
    <>
      <section aria-labelledby="company-name" className={`${companyCard} flex flex-wrap items-start gap-5`}>
        <CompanyLogo name={company.name} logoUrl={company.logoUrl} />
        <div className="min-w-0 flex-1 basis-40">
          <h2 id="company-name" className="wrap-anywhere text-xl font-bold tracking-tight">{company.name}</h2>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-secondary">
            {company.industry && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true"><Icon name="business" className="text-base" /></span>{company.industry}</span>}
            {location && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true"><Icon name="location_on" className="text-base" /></span>{location}</span>}
          </div>
          {about && <p className="mt-2 whitespace-pre-line wrap-anywhere text-sm text-secondary">{about}</p>}
        </div>
        {canEdit && (
          <a href={recruiterCompanyEditPath} className={primaryAction}>
            <span aria-hidden="true"><Icon name="edit" className="text-base" /></span> Edit Profile
          </a>
        )}
      </section>
      <section aria-labelledby="company-information" className={companyCard}>
        <h2 id="company-information" className="border-b border-outline-variant/30 pb-4 text-xl font-bold tracking-tight">Company Information</h2>
        <dl className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <CompanyFact icon="business" label="Industry">{company.industry}</CompanyFact>
          <CompanyFact icon="groups" label="Company Size">{company.companySize && `${company.companySize} employees`}</CompanyFact>
          <CompanyFact icon="location_on" label="Location">{location}</CompanyFact>
          <CompanyFact icon="language" label="Website">
            {website ? (
              <a href={website.href} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1.5 hover:underline">
                <span className="min-w-0 wrap-anywhere">{website.host}</span><span aria-hidden="true" className="shrink-0"><Icon name="open_in_new" className="shrink-0 text-sm text-secondary" /></span>
              </a>
            ) : company.website}
          </CompanyFact>
          {company.contactEmail !== undefined && <CompanyFact icon="mail" label="Contact Email">{company.contactEmail}</CompanyFact>}
        </dl>
      </section>
    </>
  );
}

function CompanySectionHeading({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <h2 className="flex items-center gap-3 border-b border-outline-variant/30 pb-4 text-xl font-bold tracking-tight">
      <span aria-hidden="true"><Icon name={icon} className="text-xl" /></span> {children}
    </h2>
  );
}

export function EditCompanyProfile({ company, membershipTag }: { company: Company; membershipTag: string | null }) {
  const { request } = useAuthenticatedApi(workspaceApi);
  const { run, busy, error } = useWorkspaceAction();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [logoUrl, setLogoUrl] = useState(company.logoUrl);
  const [logoStatus, setLogoStatus] = useState('');
  const [logoProgress, setLogoProgress] = useState(0);
  const logoUpload = useWorkspaceAction();
  const pending = busy || logoUpload.busy;

  function uploadLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || pending) return;
    setLogoStatus('');
    setLogoProgress(0);
    void logoUpload.run(async () => {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size || file.size > 2 * 1024 * 1024) {
        throw new Error('Choose a non-empty PNG, JPEG or WebP image up to 2 MB.');
      }
      const response = await requireSuccess(await request('/companies/me/logo', {
        method: 'PUT', headers: { 'Content-Type': file.type }, body: file,
        onUploadProgress: setLogoProgress,
      }));
      const result: { logoUrl: string } = await response.json();
      setLogoUrl(`${result.logoUrl}?v=${Date.now()}`);
      setLogoStatus('Company logo saved.');
    });
  }

  function deleteCompany() {
    if (!membershipTag) return;
    setConfirmingDelete(false);
    void run(async () => {
      await requireSuccess(await request('/companies/me', {
        method: 'DELETE', headers: { 'If-Match': membershipTag },
      }));
      navigate(recruiterSetupPath, { replace: true });
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '').trim();
    void run(async () => {
      const name = value('name');
      const website = value('website');
      const email = value('email');
      if (!name) throw new Error('Enter a company name.');
      if (website && !companyWebsite(website)) throw new Error('Enter a website starting with https:// or http://.');
      await requireSuccess(await request('/companies/me', jsonBody('PATCH', {
        name, website: website || null, contactEmail: email || null, industry: value('industry'),
        companySize: value('size'), city: value('city'), country: value('country'),
      })));
      navigate(recruiterCompanyPath, { replace: true });
    });
  }

  return (
    <>
      <header>
        <div className="mb-4"><BackLink href={recruiterCompanyPath}>Back to Company Profile</BackLink></div>
        <RecruiterPageHeading title="Edit Company Profile" description="Update your company information." />
      </header>
      <form onSubmit={submit} className="space-y-6">
        <fieldset disabled={pending} className={companyCard}>
          <CompanySectionHeading icon="business">Company Details</CompanySectionHeading>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <CompanyLogo name={company.name} logoUrl={logoUrl} />
            <div>
              <label className={`${secondaryAction} cursor-pointer focus-within:ring-2 focus-within:ring-primary`}>
                <span aria-hidden="true"><Icon name="photo_camera" /></span>
                {logoUpload.busy ? 'Uploading…' : logoUrl ? 'Change Logo' : 'Upload Logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={uploadLogo} />
              </label>
              <p className="mt-2 text-xs text-secondary">PNG, JPEG or WebP up to 2 MB. The logo saves immediately.</p>
              {logoUpload.busy && <UploadProgress label="company logo" percent={logoProgress} />}
              {logoStatus && <p role="status" className="mt-1 text-sm text-primary">{logoStatus}</p>}
              <WorkspaceError>{logoUpload.error}</WorkspaceError>
            </div>
          </div>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <CompanyField label="Company Name *"><input name="name" className={fieldStyle} defaultValue={company.name} autoComplete="organization" required maxLength={120} /></CompanyField>
            <CompanyField label="Industry">
              <select required name="industry" className={fieldStyle} defaultValue={company.industry}>
                <option value="">Select industry</option>
                {company.industry && !companyIndustries.includes(company.industry) && <option>{company.industry}</option>}
                {companyIndustries.map(industry => <option key={industry}>{industry}</option>)}
              </select>
            </CompanyField>
            <CompanyField label="Company Size">
              <select required name="size" className={fieldStyle} defaultValue={company.companySize}>
                <option value="">Select company size</option>
                {companySizes.map(size => <option key={size}>{size}</option>)}
              </select>
            </CompanyField>
            <CompanyField label="City"><input required name="city" className={fieldStyle} defaultValue={company.city} maxLength={100} /></CompanyField>
            <CompanyField label="Country"><input required name="country" className={fieldStyle} defaultValue={company.country} maxLength={100} /></CompanyField>
            <CompanyField label="Website"><input name="website" type="url" className={fieldStyle} defaultValue={company.website ?? ''} placeholder="https://example.com" maxLength={300} /></CompanyField>
            <CompanyField label="Contact Email"><input name="email" type="email" className={fieldStyle} defaultValue={company.contactEmail ?? ''} autoComplete="email" maxLength={254} /></CompanyField>
          </div>
        </fieldset>
        <WorkspaceError>{error}</WorkspaceError>
        <footer className="flex flex-wrap justify-end gap-3">
          <a href={recruiterCompanyPath} className={secondaryAction}>Cancel</a>
          <button type="submit" className={primaryAction} disabled={pending}>
            <span aria-hidden="true"><Icon name="check" className="text-base" /></span> {busy ? 'Saving…' : 'Save Changes'}
          </button>
        </footer>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/30 pt-5">
        <p id="company-delete-status" className="text-sm text-secondary">Deleting the company removes access for its team members.</p>
        <button type="button" onClick={() => setConfirmingDelete(true)} disabled={pending || !membershipTag} aria-describedby="company-delete-status"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-error/30 px-5 py-2 text-sm font-semibold text-error transition-colors hover:bg-error-container/40 disabled:cursor-not-allowed disabled:opacity-50">
          <span aria-hidden="true"><Icon name="delete" className="text-base" /></span>
          Delete Company
        </button>
      </div>
      {confirmingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-inverse-surface/40 p-4 backdrop-blur-sm">
          <section role="alertdialog" aria-modal="true" aria-labelledby="delete-company-title" aria-describedby="delete-company-description" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-4">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-error-container text-error"><Icon name="delete" className="text-xl" /></span>
              <div><h2 id="delete-company-title" className="text-xl font-bold">Delete {company.name}?</h2><p id="delete-company-description" className="mt-2 text-sm leading-6 text-secondary">This will remove the company and its team members’ access. This action cannot be undone.</p></div>
            </div>
            <WorkspaceError>{error}</WorkspaceError>
            <footer className="mt-6 flex justify-end gap-2 border-t border-outline-variant/25 pt-4">
              <button type="button" className={secondaryAction} disabled={busy} onClick={() => setConfirmingDelete(false)}>Cancel</button>
              <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-error px-5 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={busy} onClick={deleteCompany}><Icon name="delete" className="text-base" /> {busy ? 'Deleting…' : 'Delete Company'}</button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}

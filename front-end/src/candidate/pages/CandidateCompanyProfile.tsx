import { useEffect, useState } from 'react';
import { Sidebar } from '../../components/site/Sidebar';
import { Topbar } from '../../components/site/Topbar';
import { BackLink } from '../../components/ui/BackLink';
import { CompanyDetails } from '../../recruiter/components/CompanyProfile';
import { workspaceApi, type Company } from '../../recruiter/services/recruiterWorkspace';
import { requireSuccess } from '../../services/apiResponse';
import { candidateNavigationItems } from '../data/navigations';

export function CandidateCompanyProfile({ companyId }: { companyId: number }) {
  const [company, setCompany] = useState<Omit<Company, 'contactEmail'> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${workspaceApi}/companies/${companyId}`, { signal: controller.signal })
      .then(requireSuccess)
      .then(response => response.json())
      .then(data => {
        if (data.company?.id !== companyId) throw new Error('Company unavailable.');
        if (!controller.signal.aborted) setCompany(data.company);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('This company profile is unavailable.');
      });
    return () => controller.abort();
  }, [companyId]);

  return (
    <div className="flex min-h-screen bg-surface text-on-surface">
      <Sidebar items={candidateNavigationItems} activePath="/candidate/jobs" navigationLabel="Candidate navigation" />
      <div className="min-w-0 flex-1">
        <Topbar pageTitle="Company Profile" workspaceTitle="Candidate Workspace" />
        <main className="space-y-6 p-4 sm:p-8">
          <BackLink href="/candidate/jobs">Back to Jobs</BackLink>
          <h1 className="text-3xl font-bold tracking-tight">Company Profile</h1>
          {company ? <CompanyDetails company={company} /> : error
            ? <p role="alert" className="text-error">{error}</p>
            : <p role="status">Loading company profile…</p>}
        </main>
      </div>
    </div>
  );
}

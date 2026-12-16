import type { ReactNode } from 'react';
import { Sidebar } from '../../../components/site/Sidebar';
import { Topbar } from '../../../components/site/Topbar';
import { BackLink } from '../../../components/ui/BackLink';
import { recruiterNavigationItems } from '../../data/navigations';

export function RecruiterLayout({ children, formTitle, onBackToJobs }: {
    children: ReactNode;
    formTitle?: string;
    onBackToJobs?: () => void;
}) {
    const pathname = window.location.pathname;
    const isApplicationsActive = pathname === '/recruiter/applications' || /^\/recruiter\/jobs\/\d+\/applications(?:\/\d+)?$/.test(pathname);
    const activePath = isApplicationsActive ? '/recruiter/applications' : '/recruiter/jobs';
    const pageTitle = formTitle ?? (isApplicationsActive ? 'Applications' : 'Job Management');

    return (
        <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
            <Sidebar
                items={recruiterNavigationItems}
                activePath={activePath}
                navigationLabel="Recruiter navigation"
            />
            <div className="min-w-0 flex-1">
                <Topbar pageTitle={pageTitle} workspaceTitle="Recruiter Workspace" />
                {onBackToJobs && (
                    <div className="mx-4 mt-4 sm:mx-8">
                        <BackLink onClick={onBackToJobs}>Back to Job Management</BackLink>
                    </div>
                )}
                {children}
            </div>
        </div>
    );
}

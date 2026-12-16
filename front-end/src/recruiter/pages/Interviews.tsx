import { Sidebar } from '../../components/site/Sidebar';
import { RecruiterPageHeading } from '../components/ui/RecruiterPageHeading';
import { Topbar } from '../../components/site/Topbar';
import { recruiterNavigationItems } from '../data/navigations';
import { RecruiterInterviewsPanel } from '../components/sites/InterviewsPanel';

export function RecruiterInterviews() {
    return (
        <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
            <Sidebar
                items={recruiterNavigationItems}
                activePath="/recruiter/interviews"
                navigationLabel="Recruiter navigation"
            />

            <div className="flex min-w-0 flex-1 flex-col">
                <Topbar
                    pageTitle="Interviews"
                    workspaceTitle="Recruiter Workspace"
                />

                <main className="min-w-0 flex-1 p-4 sm:p-8">
                    <div className="flex w-full flex-col gap-6">
                        <div>
                            <RecruiterPageHeading title="Interviews" description="Manage your upcoming and completed interviews." />
                        </div>

                        <RecruiterInterviewsPanel />
                    </div>
                </main>
            </div>
        </div>
    );
}

import { Sidebar } from '../../components/site/Sidebar';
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
                            <h1 className="text-3xl font-extrabold tracking-tight">
                                Interviews
                            </h1>

                            <p className="mt-1.5 text-body-md text-secondary">
                                Manage your upcoming and completed interviews.
                            </p>
                        </div>

                        <RecruiterInterviewsPanel />
                    </div>
                </main>
            </div>
        </div>
    );
}

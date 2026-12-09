import { Sidebar } from '../../components/site/Sidebar';
import { Topbar } from '../../components/site/Topbar';
import { candidateNavigationItems } from '../data/navigations';
import { InterviewsPanel } from '../components/site/InterviewsPanel';

export function Interviews() {
    return (
        <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
            <Sidebar
                activePath="/candidate/interviews"
                items={candidateNavigationItems}
                navigationLabel="Candidate navigation"
            />

            <div className="flex min-w-0 flex-1 flex-col">
                <Topbar
                    pageTitle="My Interviews"
                    workspaceTitle="Candidate Workspace"
                />

                <main className="min-w-0 flex-1 p-4 sm:p-8">
                    <div className="flex w-full flex-col gap-6">
                        <div>
                            <h1 className="text-3xl font-extrabold tracking-tight">
                                My Interviews
                            </h1>

                            <p className="mt-1.5 text-body-md text-secondary">
                                View your upcoming and completed interviews.
                            </p>
                        </div>

                        <InterviewsPanel />
                    </div>
                </main>
            </div>
        </div>
    );
}
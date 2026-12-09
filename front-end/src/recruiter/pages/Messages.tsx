import { Sidebar } from '../../components/site/Sidebar';
import { Topbar } from '../../components/site/Topbar';
import { recruiterNavigationItems } from '../data/navigations';
import { RecruiterMessagesPanel } from '../components/sites/MessagesPanel';

export function RecruiterMessages() {
    return (
        <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
            <Sidebar
                items={recruiterNavigationItems}
                activePath="/recruiter/messages"
                navigationLabel="Recruiter navigation"
            />

            <div className="flex min-w-0 flex-1 flex-col">
                <Topbar
                    pageTitle="Messages"
                    workspaceTitle="Recruiter Workspace"
                />

                <main className="min-w-0 flex-1 p-4 sm:p-8">
                    <h1 className="text-3xl font-extrabold tracking-tight">
                        Messages
                    </h1>

                    <p className="mt-1 text-sm text-secondary">
                        Chat with candidates about their applications.
                    </p>
                    <RecruiterMessagesPanel />
                </main>
            </div>
        </div>
    );
}
import { Sidebar } from '../../components/site/Sidebar';
import { Topbar } from '../../components/site/Topbar';
import { MessagesPanel } from '../../components/site/MessagesPanel';
import { candidateNavigationItems } from '../data/navigations';

export function Messages() {
    return (
        <div className="flex h-dvh bg-surface font-body-md text-on-surface">
            <Sidebar
                activePath="/candidate/messages"
                items={candidateNavigationItems}
                navigationLabel="Candidate navigation"
            />
            <div className="flex min-w-0 flex-1 flex-col">
                <Topbar
                    pageTitle="Messages"
                    workspaceTitle="Candidate Workspace"
                />
                <main className="flex min-h-0 min-w-0 flex-1 flex-col p-3 sm:p-6 lg:p-8">
                    <h1 className="text-3xl font-extrabold tracking-tight">
                        Messages
                    </h1>
                    <p className="mt-1 text-sm text-secondary">
                        Chat with recruiters about your applications.
                    </p>
                    <MessagesPanel />
                </main>
            </div>
        </div>
    );
}

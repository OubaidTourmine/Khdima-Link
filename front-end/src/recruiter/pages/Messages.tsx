import { Sidebar } from '../../components/site/Sidebar';
import { RecruiterPageHeading } from '../components/ui/RecruiterPageHeading';
import { Topbar } from '../../components/site/Topbar';
import { recruiterNavigationItems } from '../data/navigations';
import { MessagesPanel } from '../../components/site/MessagesPanel';

export function RecruiterMessages() {
    return (
        <div className="flex h-dvh bg-surface font-body-md text-on-surface">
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

                <main className="flex min-h-0 min-w-0 flex-1 flex-col p-3 sm:p-6 lg:p-8">
                    <RecruiterPageHeading title="Messages" description="Chat with candidates about their applications." />
                    <MessagesPanel />
                </main>
            </div>
        </div>
    );
}

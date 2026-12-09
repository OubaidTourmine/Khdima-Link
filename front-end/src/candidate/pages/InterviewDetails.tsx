import { Sidebar } from '../../components/site/Sidebar';
import { Topbar } from '../../components/site/Topbar';
import { Icon } from '../../components/ui/Icon';
import { candidateNavigationItems } from '../data/navigations';
import { initialInterviews } from '../data/interviews';
import { InterviewSummary } from '../components/ui/InterviewSummary';
import { InterviewOverview } from '../components/ui/InterviewOverview';

type InterviewDetailsProps = {
    interviewId: string;
};

export function InterviewDetails({
    interviewId,
}: InterviewDetailsProps) {
    const interview = initialInterviews.find(
        (item) => item.id === interviewId,
    );

    return (
        <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
            <Sidebar
                items={candidateNavigationItems}
                activePath="/candidate/interviews"
                navigationLabel="Candidate navigation"
            />

            <div className="flex min-w-0 flex-1 flex-col">
                <Topbar
                    pageTitle="Interview Details"
                    workspaceTitle="Candidate Workspace"
                />

                <main className="min-w-0 flex-1 p-4 sm:p-8">
                    <div className="flex w-full flex-col gap-6">
                        <a
                            href="/candidate/interviews"
                            className="group inline-flex items-center gap-2 self-start rounded py-1 text-[13px] font-medium text-tertiary transition-colors hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <span aria-hidden="true" className="inline-flex">
                                <Icon
                                    name="arrow_back"
                                    className="text-[16px] leading-none transition-transform group-hover:-translate-x-0.5"
                                />
                            </span>
                            <span>Back to My Interviews</span>
                        </a>

                        {interview ? (
                            <>
                                <InterviewSummary interview={interview} />
                                <InterviewOverview interview={interview} />
                            </>
                        ) : (
                            <p role="status">
                                Interview not found.
                            </p>
                        )}

                    </div>
                </main>
            </div>
        </div>
    );
}

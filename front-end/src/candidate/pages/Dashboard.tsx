import { candidateNavigationItems } from '../data/navigations';
import type { Job } from "../types/job";
import { Sidebar } from "../../components/site/Sidebar";
import { Topbar } from "../../components/site/Topbar";

interface DashboardProps {
    jobs: Job[];
    appliedJobIds: number[];
}

export function Dashboard(props: DashboardProps) {

    // TODO 1: Calculate total jobs
    const totalJobs = props.jobs.length

    // TODO 2: Calculate total applications
    const totalAppliedJobs = props.appliedJobIds.length
    // TODO 3: Filter jobs that the user applied to
    const appliedJobs = props.jobs.filter((job) => {
    // Your condition here
    return props.appliedJobIds.includes(job.id);
});

    return (
        <div className="flex min-h-screen bg-surface text-on-surface">
            <Sidebar
              items={candidateNavigationItems}
              activePath="/dashboard"
              navigationLabel="Candidate navigation"
            />
            <div className="min-w-0 flex-1">
                <Topbar pageTitle="Dashboard" workspaceTitle="Candidate Workspace" />
                <main className="p-4 sm:p-8">
                    <h1 className="text-2xl font-bold">Dashboard</h1>
                    <div className="mt-6 grid grid-cols-2 gap-4">
                        <article className="rounded-lg border p-4">
                            <p>Total Jobs</p>
                            <strong>{totalJobs}</strong>
                        </article>
                        <article className="rounded-lg border p-4">
                            <p>Total Applied Jobs</p>
                            <strong>{totalAppliedJobs}</strong>
                        </article>
                        <section className="col-span-2 mt-6">
                            <h2>Recent Applications</h2>

                            {appliedJobs.length === 0 ? (
                                <p>No applications yet.</p>
                            ) : (
                                appliedJobs.map((job) => (
                                    <article key={job.id}>
                                        <h3>{job.title}</h3>
                                        <p>{job.company}</p>
                                    </article>
                                ))
                            )}
                        </section>
                    </div>
                </main>
            </div>
        </div>
    );
}

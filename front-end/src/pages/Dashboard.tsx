import type { Job } from "../types/job";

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
        <div>
            <h1>Dashboard</h1>
            <div className="grid grid-cols-2 gap-4">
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
        </div>
    );
}
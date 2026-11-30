import { AppError } from "../utils/app-error.js";

const JOBS_SERVICE_URL = process.env.JOBS_SERVICE_URL;

export async function findPublishedJob(jobId: number) {
    if (!JOBS_SERVICE_URL) {
        throw new Error("JOBS_SERVICE_URL is not configured");
    }

    let response: Response;

    try {
        response = await fetch(
            `${JOBS_SERVICE_URL}/api/company-jobs/jobs/${jobId}`,
            {
                signal: AbortSignal.timeout(5000)
            }
        );
    } catch (error) {
        console.error("Jobs service connection failed:", error);

        throw new AppError(
            503,
            "Jobs service is temporarily unavailable"
        );
    }

    if (response.status === 404) {
        return null;
    }

    if (!response.ok) {
        throw new AppError(
            502,
            "Jobs service returned an unexpected response"
        );
    }

    return response.json();
}
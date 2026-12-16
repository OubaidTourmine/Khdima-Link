import { isIdentityUserId, isValidId } from "../chat-access-policy.js";
import { asRecord, fetchInternalBatch } from "./internal-batch.js";

export function findDisplayNames(userIds: string[]) {
    return fetchInternalBatch(
        process.env.IDENTITY_SERVICE_URL, process.env.IDENTITY_DISPLAY_NAMES_TOKEN,
        "/internal/users/display-names", "userIds", "users", userIds,
        value => {
            const { id, firstName, lastName } = asRecord(value) ?? {};
            if (isIdentityUserId(id) && typeof firstName === "string" && typeof lastName === "string") {
                return { id: id.toLowerCase(), firstName, lastName };
            }
        },
    );
}

export function findJobSummaries(jobIds: number[]) {
    return fetchInternalBatch(
        process.env.JOBS_SERVICE_URL, process.env.COMPANY_JOBS_INTERNAL_TOKEN,
        "/internal/jobs/summaries", "jobIds", "jobs", jobIds,
        value => {
            const { id, title, company } = asRecord(value) ?? {};
            const { id: companyId, name } = asRecord(company) ?? {};
            if (isValidId(id) && typeof title === "string" && isValidId(companyId) && typeof name === "string") {
                return { id, title, company: { id: companyId, name } };
            }
        },
    );
}

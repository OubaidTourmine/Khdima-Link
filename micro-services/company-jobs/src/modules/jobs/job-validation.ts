import { HttpError } from "../../utils/http-error.js";

export const WORK_MODES = ["REMOTE", "HYBRID", "ONSITE"] as const;
export const JOB_STATUSES = ["DRAFT", "PUBLISHED", "CLOSED"] as const;
export const JOB_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP"] as const;
export const JOB_SORT_FIELDS = ["id", "title", "createdAt", "updatedAt"] as const;
export const JOB_SORT_ORDERS = ["asc", "desc"] as const;

export type WorkModeValue = (typeof WORK_MODES)[number];
export type JobStatusValue = (typeof JOB_STATUSES)[number];
export type JobTypeValue = (typeof JOB_TYPES)[number];
export type JobSortField = (typeof JOB_SORT_FIELDS)[number];
export type JobSortOrder = (typeof JOB_SORT_ORDERS)[number];

export interface CreateJobInput {
    title: string;
    location: string;
    workMode: WorkModeValue;
    jobType: JobTypeValue;
    description: string;
    responsibilities: string[];
    requirements: string[];
}

export type UpdateJobInput = Partial<CreateJobInput>;

export interface ListJobsQuery {
    q?: string;
    status?: JobStatusValue;
    page: number;
    limit: number;
    sort: JobSortField;
    order: JobSortOrder;
}

const EDITABLE_KEYS = [
    "title",
    "location",
    "workMode",
    "jobType",
    "description",
    "responsibilities",
    "requirements",
] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function requirePlainObject(value: unknown): Record<string, unknown> {
    if (!isPlainObject(value)) {
        throw new HttpError(400, "Request body must be an object");
    }
    return value;
}

function validateKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
    const unknownKey = Object.keys(value).find((key) => !allowed.includes(key));
    if (unknownKey !== undefined) {
        throw new HttpError(400, `Unknown field: ${unknownKey}`);
    }
}

function validateText(value: unknown, field: string, maxLength: number): string {
    if (typeof value !== "string") {
        throw new HttpError(400, `Invalid ${field}`);
    }
    const trimmed = value.trim();
    if (trimmed.length < 1 || trimmed.length > maxLength) {
        throw new HttpError(400, `Invalid ${field}`);
    }
    return trimmed;
}

function validateWorkMode(value: unknown): WorkModeValue {
    if (typeof value !== "string" || !WORK_MODES.includes(value as WorkModeValue)) {
        throw new HttpError(400, "Invalid workMode");
    }
    return value as WorkModeValue;
}

function validateJobType(value: unknown): JobTypeValue {
    if (typeof value !== "string" || !JOB_TYPES.includes(value as JobTypeValue)) {
        throw new HttpError(400, "Invalid jobType");
    }
    return value as JobTypeValue;
}

function validateStringArray(value: unknown, field: string): string[] {
    if (!Array.isArray(value) || value.length < 1 || value.length > 100) {
        throw new HttpError(400, `Invalid ${field}`);
    }
    return value.map((item) => validateText(item, field, 500));
}

function validateEditableFields(value: Record<string, unknown>, partial: boolean): UpdateJobInput {
    const result: UpdateJobInput = {};

    for (const key of EDITABLE_KEYS) {
        if (!Object.hasOwn(value, key)) {
            if (!partial) {
                throw new HttpError(400, `Missing required field: ${key}`);
            }
            continue;
        }

        switch (key) {
            case "title":
                result.title = validateText(value.title, "title", 200);
                break;
            case "location":
                result.location = validateText(value.location, "location", 200);
                break;
            case "workMode":
                result.workMode = validateWorkMode(value.workMode);
                break;
            case "jobType":
                result.jobType = validateJobType(value.jobType);
                break;
            case "description":
                result.description = validateText(value.description, "description", 10_000);
                break;
            case "responsibilities":
                result.responsibilities = validateStringArray(value.responsibilities, "responsibilities");
                break;
            case "requirements":
                result.requirements = validateStringArray(value.requirements, "requirements");
                break;
        }
    }

    return result;
}

export function validateCreateJobBody(body: unknown): CreateJobInput {
    const value = requirePlainObject(body);
    validateKeys(value, EDITABLE_KEYS);
    return validateEditableFields(value, false) as CreateJobInput;
}

export function validateUpdateJobBody(body: unknown): UpdateJobInput {
    const value = requirePlainObject(body);
    validateKeys(value, EDITABLE_KEYS);
    if (Object.keys(value).length === 0) {
        throw new HttpError(400, "Request body must contain at least one editable field");
    }
    return validateEditableFields(value, true);
}

export function validateJobIdParam(raw: unknown): number {
    if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) {
        throw new HttpError(400, "Invalid jobId");
    }
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id > 2_147_483_647) {
        throw new HttpError(400, "Invalid jobId");
    }
    return id;
}

function parsePositiveInteger(value: unknown, field: string): number {
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
        throw new HttpError(400, `Invalid ${field}`);
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed)) {
        throw new HttpError(400, `Invalid ${field}`);
    }
    return parsed;
}

export function validateListJobsQuery(query: Record<string, unknown>): ListJobsQuery {
    const allowed = ["q", "status", "page", "limit", "sort", "order"];
    validateKeys(query, allowed);

    let q: string | undefined;
    if (Object.hasOwn(query, "q")) {
        if (typeof query.q !== "string") {
            throw new HttpError(400, "Invalid q");
        }
        q = query.q.trim();
        if (q.length > 200) {
            throw new HttpError(400, "Invalid q");
        }
    }

    let status: JobStatusValue | undefined;
    if (Object.hasOwn(query, "status")) {
        if (typeof query.status !== "string" || !JOB_STATUSES.includes(query.status as JobStatusValue)) {
            throw new HttpError(400, "Invalid status");
        }
        status = query.status as JobStatusValue;
    }

    const page = Object.hasOwn(query, "page") ? parsePositiveInteger(query.page, "page") : 1;
    const limit = Object.hasOwn(query, "limit") ? parsePositiveInteger(query.limit, "limit") : 10;
    if (limit > 50) {
        throw new HttpError(400, "Invalid limit");
    }

    const sort = Object.hasOwn(query, "sort") ? query.sort : "updatedAt";
    if (typeof sort !== "string" || !JOB_SORT_FIELDS.includes(sort as JobSortField)) {
        throw new HttpError(400, "Invalid sort");
    }

    const order = Object.hasOwn(query, "order") ? query.order : "desc";
    if (typeof order !== "string" || !JOB_SORT_ORDERS.includes(order as JobSortOrder)) {
        throw new HttpError(400, "Invalid order");
    }

    return {
        ...(q !== undefined ? { q } : {}),
        ...(status !== undefined ? { status } : {}),
        page,
        limit,
        sort: sort as JobSortField,
        order: order as JobSortOrder,
    };
}

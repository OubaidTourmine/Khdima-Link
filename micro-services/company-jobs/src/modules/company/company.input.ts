const companySizes = new Set([
    "1-10", "11-50", "51-200", "201-500", "501-1000", "1001-5000", "5001-10000", "10001+",
]);

export class CompanyInputError extends Error {}

function readString(value: unknown, field: string, maxLength: number) {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (!trimmed || trimmed.length > maxLength || trimmed.includes("\u0000")) {
        throw new CompanyInputError(`${field} must be a non-empty string of at most ${maxLength} characters`);
    }
    return trimmed;
}

function readUrl(input: unknown, field: "website" | "linkedinUrl") {
    const value = readString(input, field, 2048);
    if (!/^https?:\/\/[^/?#]/i.test(value) || /[\s\\]/u.test(value) || !URL.canParse(value)) {
        throw new CompanyInputError(`${field} must be an absolute HTTP(S) URL`);
    }
    const url = new URL(value);
    if (url.username || url.password) {
        throw new CompanyInputError(`${field} must be an absolute HTTP(S) URL without credentials`);
    }
    if (field === "linkedinUrl" && (url.protocol !== "https:" ||
        !["linkedin.com", "www.linkedin.com"].includes(url.hostname) ||
        url.port || !/^\/company\/[a-z0-9][a-z0-9_-]*\/?$/i.test(url.pathname))) {
        throw new CompanyInputError("linkedinUrl must be an HTTPS LinkedIn company URL");
    }
    return value;
}

function readFoundedYear(year: unknown) {
    const currentYear = new Date().getUTCFullYear();
    if (typeof year !== "number" || !Number.isInteger(year) || year < 1800 || year > currentYear) {
        throw new CompanyInputError(`foundedYear must be an integer between 1800 and ${currentYear}`);
    }
    return year;
}

function readCompanySize(value: unknown) {
    const companySize = readString(value, "companySize", 10);
    if (!companySizes.has(companySize)) {
        throw new CompanyInputError("companySize must be a supported company size");
    }
    return companySize;
}

function readContactEmail(input: unknown) {
    const email = readString(input, "contactEmail", 254);
    const [local, domain, extra] = email.split("@");
    const localPart = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i;
    const domainName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
    if (extra !== undefined || local.length > 64 || !localPart.test(local) || !domain || !domainName.test(domain)) {
        throw new CompanyInputError("contactEmail must be a valid email address");
    }
    return email;
}

const fieldValidators = {
    name: (value: unknown) => readString(value, "name", 150),
    description: (value: unknown) => readString(value, "description", 5000),
    industry: (value: unknown) => readString(value, "industry", 100),
    companySize: readCompanySize,
    country: (value: unknown) => readString(value, "country", 100),
    city: (value: unknown) => readString(value, "city", 100),
    website: (value: unknown) => readUrl(value, "website"),
    contactEmail: readContactEmail,
    foundedYear: readFoundedYear,
    linkedinUrl: (value: unknown) => readUrl(value, "linkedinUrl"),
};

type CompanyField = keyof typeof fieldValidators;
const optionalFields = ["website", "contactEmail", "foundedYear", "linkedinUrl"] as const;
type OptionalField = typeof optionalFields[number];
const clearableFields = new Set<CompanyField>(optionalFields);

export type CompanyProfilePatch = {
    [Field in CompanyField]?: ReturnType<typeof fieldValidators[Field]> | (Field extends OptionalField ? null : never);
};

function readCompanyBody(value: unknown) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new CompanyInputError("Company request must be a JSON object");
    }
    const body = value as Record<string, unknown>;
    if (Object.keys(body).some(field => !Object.hasOwn(fieldValidators, field))) {
        throw new CompanyInputError("Company request contains unsupported fields");
    }
    return body;
}

export function parseCompanyInput(value: unknown) {
    const body = readCompanyBody(value);
    const companySize = fieldValidators.companySize(body.companySize);
    return {
        name: fieldValidators.name(body.name),
        description: fieldValidators.description(body.description),
        industry: fieldValidators.industry(body.industry),
        companySize,
        country: fieldValidators.country(body.country),
        city: fieldValidators.city(body.city),
        website: Object.hasOwn(body, "website") ? fieldValidators.website(body.website) : null,
        contactEmail: body.contactEmail == null ? null : fieldValidators.contactEmail(body.contactEmail),
        foundedYear: Object.hasOwn(body, "foundedYear") ? fieldValidators.foundedYear(body.foundedYear) : null,
        linkedinUrl: Object.hasOwn(body, "linkedinUrl") ? fieldValidators.linkedinUrl(body.linkedinUrl) : null,
    };
}

export function parseCompanyPatch(value: unknown): CompanyProfilePatch {
    const body = readCompanyBody(value);
    const fields = Object.keys(body) as CompanyField[];
    if (fields.length === 0) {
        throw new CompanyInputError("Company update must include at least one profile field");
    }
    return Object.fromEntries(fields.map(field => {
        const input = body[field];
        return [field, input === null && clearableFields.has(field) ? null : fieldValidators[field](input)];
    }));
}

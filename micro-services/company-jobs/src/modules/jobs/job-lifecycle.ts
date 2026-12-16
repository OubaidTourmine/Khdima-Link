export const JOB_TRANSITIONS = {
    publish: { from: "DRAFT", to: "PUBLISHED" },
    close: { from: "PUBLISHED", to: "CLOSED" },
    reopen: { from: "CLOSED", to: "PUBLISHED" },
} as const;

export type JobLifecycleAction = keyof typeof JOB_TRANSITIONS;

export const EDITABLE_JOB_STATUSES = ["DRAFT", "PUBLISHED"] as const;

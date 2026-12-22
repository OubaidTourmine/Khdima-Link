export const OAUTH_REDIRECT_ERROR_CODES = [
    "oauth_denied",
    "oauth_state_mismatch",
    "oauth_failed",
    "oauth_email_missing",
    "oauth_email_already_registered",
    "account_disabled",
] as const;

export const OAUTH_NOT_CONFIGURED_CODE = "oauth_not_configured" as const;

export type OAuthErrorCode = typeof OAUTH_REDIRECT_ERROR_CODES[number];

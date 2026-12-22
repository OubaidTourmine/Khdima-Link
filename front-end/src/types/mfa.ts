export type MfaStatus = {
    enabled: boolean;
};

export type MfaEnrollment = {
    secret: string;
    otpauthUrl: string;
};

// A 202 response means login still needs a verification code.
export type MfaChallenge = {
    mfaRequired: true;
    challengeToken: string;
};

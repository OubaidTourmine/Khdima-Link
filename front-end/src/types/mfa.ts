export type MfaStatus = {
    enabled: boolean;
};

// Manual setup only needs the key entered in the authenticator app.
export type MfaEnrollment = {
    secret: string;
};

// A 202 response means login still needs a verification code.
export type MfaChallenge = {
    mfaRequired: true;
    challengeToken: string;
};

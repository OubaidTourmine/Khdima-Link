import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

const registerFields = {
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    email: emailSchema,
    password: z.string().min(12).max(128),
};

export const registerSchema = z.object({
    ...registerFields,
    role: z.enum(["CANDIDATE", "RECRUITER"]),
});

export const loginSchema = z.object({
    email: emailSchema,
    password: z.string().min(1).max(128),
    rememberMe: z.boolean().optional(),
});

export const googleLoginSchema = z.object({
    idToken: z.string().min(1),
    role: z.enum(["CANDIDATE", "RECRUITER"]).optional(),
});

export const googleLinkSchema = z.object({ idToken: z.string().min(1) });
export const mfaCodeSchema = z.object({ code: z.string().min(6).max(64) });
export const mfaChallengeSchema = z.object({
    challengeToken: z.string().min(1),
    code: z.string().min(6).max(64),
    rememberMe: z.boolean().optional(),
});
export const mfaEnrollmentSchema = z.union([
    z.object({ password: z.string().min(1).max(128) }),
    z.object({ googleIdToken: z.string().min(1) }),
]);

export const adminUserUpdateSchema = z.object({
    role: z.enum(["CANDIDATE", "RECRUITER", "ADMIN"]).optional(),
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
}).refine((value) => value.role !== undefined || value.status !== undefined);

export const adminUsersQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;
export type AdminUserUpdateInput = z.infer<typeof adminUserUpdateSchema>;

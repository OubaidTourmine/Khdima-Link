import { z } from "zod";

export const fortytwoStartQuerySchema = z.object({
    rememberMe: z.enum(["true", "false"]).optional(),
});

export const fortytwoCallbackQuerySchema = z.object({
    code: z.string().optional(),
    state: z.string().optional(),
    error: z.string().optional(),
    error_description: z.string().optional(),
});

export const oauthStateCookieSchema = z.object({
    state: z.string().min(1),
    rememberMe: z.boolean(),
});

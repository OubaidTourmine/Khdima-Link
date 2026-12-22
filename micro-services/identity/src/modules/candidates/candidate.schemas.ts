import { z } from "zod";

const nullableText = (max: number) => z.string().trim().max(max).transform((value) => value || null).optional();

export const updateCandidateProfileSchema = z.object({
    displayName: z.string().trim().min(1).max(100).transform((value) => value.replace(/\s+/g, " ")).optional(),
    professionalTitle: nullableText(100),
    phone: z.string().trim().max(30).regex(/^[0-9 +().-]*$/).refine((value) => value.length === 0 || /\d/.test(value)).transform((value) => value || null).optional(),
    location: nullableText(100),
    summary: nullableText(2000),
});

export type UpdateCandidateProfileInput = z.infer<typeof updateCandidateProfileSchema>;

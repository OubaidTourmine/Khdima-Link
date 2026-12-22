import { HttpError } from "../../middleware/errorHandler";
import { findCandidateProfile, updateCandidateProfile } from "./candidate.repository";
import type { UpdateCandidateProfileInput } from "./candidate.schemas";

function toProfile(user: NonNullable<Awaited<ReturnType<typeof findCandidateProfile>>>) {
    return {
        userId: user.id,
        displayName: `${user.firstName} ${user.lastName}`.trim(),
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        professionalTitle: user.candidateProfile?.professionalTitle ?? null,
        phone: user.candidateProfile?.phone ?? null,
        location: user.candidateProfile?.location ?? null,
        summary: user.candidateProfile?.summary ?? null,
        updatedAt: user.candidateProfile?.updatedAt ?? null,
    };
}

export async function getMyCandidateProfile(userId: string) {
    const user = await findCandidateProfile(userId);
    if (!user) throw new HttpError(404, "User not found");
    return toProfile(user);
}

export async function patchMyCandidateProfile(userId: string, input: UpdateCandidateProfileInput) {
    const { displayName: _displayName, ...profileFields } = input;
    const user = await updateCandidateProfile(userId, input.displayName, profileFields);
    if (!user) throw new HttpError(404, "User not found");
    return toProfile(user);
}

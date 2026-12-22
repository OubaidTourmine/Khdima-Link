import { prisma } from "../../db/prisma";
import { HttpError } from "../../middleware/errorHandler";

export function findCandidateProfile(userId: string) {
    return prisma.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            candidateProfile: {
                select: { professionalTitle: true, phone: true, location: true, summary: true, updatedAt: true },
            },
        },
    });
}

export function updateCandidateProfile(
    userId: string,
    displayName: string | undefined,
    profileFields: { professionalTitle?: string | null; phone?: string | null; location?: string | null; summary?: string | null },
) {
    return prisma.$transaction(async (tx) => {
        const [account] = await tx.$queryRaw<{ status: string }[]>`
            SELECT status FROM "User" WHERE id = ${userId} FOR UPDATE
        `;
        if (account?.status !== "ACTIVE") throw new HttpError(401, "Inactive or invalid account");
        const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, firstName: true, lastName: true } });
        if (!user) return null;

        if (displayName !== undefined) {
            const currentDisplayName = `${user.firstName} ${user.lastName}`.replace(/\s+/g, " ").trim();
            if (displayName !== currentDisplayName) {
                const splitAt = displayName.indexOf(" ");
                if (splitAt < 0) throw new HttpError(400, "Display name must include a first and last name");
                await tx.user.update({
                    where: { id: userId },
                    data: { firstName: displayName.slice(0, splitAt), lastName: displayName.slice(splitAt + 1) },
                });
            }
        }
        await tx.candidateProfile.upsert({
            where: { userId },
            create: { userId, ...profileFields },
            update: profileFields,
        });

        return tx.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                candidateProfile: {
                    select: { professionalTitle: true, phone: true, location: true, summary: true, updatedAt: true },
                },
            },
        });
    });
}

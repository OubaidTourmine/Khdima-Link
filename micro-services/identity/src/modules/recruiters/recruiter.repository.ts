import { prisma } from "../../db/prisma";
import { HttpError } from "../../middleware/errorHandler";

const recruiterProfileFields = {
    firstName: true,
    lastName: true,
    email: true,
    recruiterProfile: { select: { professionalTitle: true, phone: true, location: true } },
} as const;

export function findRecruiterProfile(userId: string) {
    return prisma.user.findUnique({
        where: { id: userId, role: "RECRUITER", status: "ACTIVE" },
        select: recruiterProfileFields,
    });
}

export function updateRecruiterProfile(
    userId: string,
    displayName: string | undefined,
    profileFields: { professionalTitle?: string | null; phone?: string | null; location?: string | null },
) {
    return prisma.$transaction(async tx => {
        // Serialize with account deletion and concurrent partial profile updates.
        const [user] = await tx.$queryRaw<{ firstName: string; lastName: string }[]>`
            SELECT "firstName", "lastName" FROM "User"
            WHERE id = ${userId} AND role = 'RECRUITER' AND status = 'ACTIVE'
            FOR UPDATE
        `;
        if (!user) throw new HttpError(401, "Inactive or invalid account");

        const currentName = `${user.firstName} ${user.lastName}`.replace(/\s+/g, " ").trim();
        if (displayName !== undefined && displayName !== currentName) {
            const splitAt = displayName.indexOf(" ");
            if (splitAt < 0) throw new HttpError(400, "Display name must include a first and last name");
            await tx.user.update({
                where: { id: userId },
                data: { firstName: displayName.slice(0, splitAt), lastName: displayName.slice(splitAt + 1) },
            });
        }
        if (Object.keys(profileFields).length > 0) {
            await tx.recruiterProfile.upsert({
                where: { userId },
                create: { userId, ...profileFields },
                update: profileFields,
            });
        }
        return tx.user.findUniqueOrThrow({ where: { id: userId }, select: recruiterProfileFields });
    });
}

export function findTeamMemberProfiles(userIds: string[]) {
    return prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, firstName: true, lastName: true, email: true },
    });
}

export function findInvitationAccount(email: string) {
    return prisma.user.findUnique({
        where: { email },
        select: { id: true, role: true, status: true, emailVerifiedAt: true },
    });
}

export function findActiveRecruiter(id: string) {
    return prisma.user.findUnique({
        where: { id, role: "RECRUITER", status: "ACTIVE" },
        select: { id: true },
    });
}

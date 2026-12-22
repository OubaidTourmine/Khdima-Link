import { prisma } from "../../db/prisma";

export function findTeamMemberProfiles(userIds: string[]) {
    return prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, firstName: true, lastName: true, email: true },
    });
}

export function findActiveRecruiterByEmail(email: string) {
    return prisma.user.findUnique({
        where: { email, role: "RECRUITER", status: "ACTIVE" },
        select: { id: true },
    });
}

export function findActiveRecruiter(id: string) {
    return prisma.user.findUnique({
        where: { id, role: "RECRUITER", status: "ACTIVE" },
        select: { id: true },
    });
}

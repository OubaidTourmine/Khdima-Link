import { prisma } from "../../db/prisma";

export function findActiveRecruiter(id: string) {
    return prisma.user.findUnique({
        where: { id, role: "RECRUITER", status: "ACTIVE" },
        select: { id: true },
    });
}

import { prisma } from "../../lib/prisma.js";
import type { Application } from "../../generated/prisma/client.js";

type CreateCvData = {
    candidateUserId: string;
    filename: string;
    storageKey: string;
    sizeBytes: number;
    isDefault: boolean;
};

export function createCv(data: CreateCvData) {
    return prisma.cV.create({ data });
}

export function countActiveCvsByCandidateUserId(candidateUserId: string) {
    return prisma.cV.count({ where: { candidateUserId, deletedAt: null } });
}

export function findCvsByCandidateUserId(candidateUserId: string) {
    return prisma.cV.findMany({
        where: { candidateUserId, deletedAt: null },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
}

export function findCvByIdAndCandidateUserId(id: number, candidateUserId: string) {
    return prisma.cV.findFirst({ where: { id, candidateUserId, deletedAt: null } });
}

export function findCvForDeletion(id: number, candidateUserId: string) {
    return prisma.cV.findFirst({
        where: { id, candidateUserId, deletedAt: null },
        select: { id: true, storageKey: true },
    });
}

export function hardDeleteCandidateCv(id: number, candidateUserId: string) {
    return prisma.cV.deleteMany({ where: { id, candidateUserId, deletedAt: null } });
}

export function softDeleteCandidateCv(id: number, candidateUserId: string) {
    return prisma.cV.updateMany({
        where: { id, candidateUserId, deletedAt: null },
        data: { deletedAt: new Date() },
    });
}

export async function findCvForApplication(
    { cvId, candidateId, candidateUserId }: Pick<Application, "cvId" | "candidateId" | "candidateUserId">,
) {
    if (cvId === null) return null;
    return prisma.cV.findUnique({
        where: { id: cvId, candidateId, candidateUserId },
        select: { id: true, filename: true, sizeBytes: true, storageKey: true },
    });
}

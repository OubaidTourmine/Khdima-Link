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

export function findCvsByCandidateUserId(candidateUserId: string) {
    return prisma.cV.findMany({
        where: { candidateUserId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
}

export function findCvByIdAndCandidateUserId(id: number, candidateUserId: string) {
    return prisma.cV.findUnique({ where: { id, candidateUserId } });
}

export async function findCvForApplication(
    { cvId, candidateId, candidateUserId }: Pick<Application, "cvId" | "candidateId" | "candidateUserId">,
) {
    return prisma.cV.findUnique({
        where: { id: cvId, candidateId, candidateUserId },
        select: { id: true, filename: true, sizeBytes: true, storageKey: true },
    });
}

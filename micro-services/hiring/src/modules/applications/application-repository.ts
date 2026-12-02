import { prisma } from "../../lib/prisma.js";

export type CreateApplicationData = {
    candidateId: number;
    jobId: number;
    cvId: number;
    applicationNote?: string;
};

export async function createApplication(
    data: CreateApplicationData
) {
    return  prisma.application.create({
        data
    })
}


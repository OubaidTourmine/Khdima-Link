import { prisma } from "../../lib/prisma.js";

type createCv = {
    candidateId: number;
    filename: string;
    storageKey: string;
    sizeBytes: number;
    isDefault: boolean;
}

export async function createCv(data : createCv ) {
    return prisma.cV.create({
        data
    });
}

export async function findCvsByCandidateId(candidateId : number)
{
    return await prisma.cV.findMany({
        where : {
            candidateId,
        },
        orderBy: {
        createdAt: "desc"
        }
    })
}
export async function findCvByIdAndCandidateId(
    cvId: number,
    candidateId: number
) {
   return prisma.cV.findFirst({
       where : 
       {
           id : cvId,
           candidateId
        }
   })
}
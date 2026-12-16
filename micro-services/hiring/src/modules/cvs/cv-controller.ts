import type { Request , Response } from "express";
import type { CandidateAuthLocals } from "../../middleware/candidate-auth.js";
import { saveCv, getCvs } from "./cv-service.js";


export async function uploadCv(req : Request , res : Response<unknown, CandidateAuthLocals> )
{
    const candidateUserId = res.locals.candidateAuth.userId
    if (!req.file){
        res.status(400).json({"error":"Missing file"})
        return;
    }
    const header = req.file.buffer.subarray(0, 5).toString("ascii");
    if (header !== "%PDF-")
    {
        res.status(400).json({"error":"Only PDF files are allowed"})
        return;
    }
    const cv = await saveCv(candidateUserId, req.file);

    res.status(201).json({
        id: cv.id,
        filename: cv.filename,
        sizeBytes: cv.sizeBytes,
        updatedAt: cv.updatedAt,
        isDefault: cv.isDefault
    });
}

export async function listCvs(req : Request , res : Response<unknown, CandidateAuthLocals>)
{
    const candidateUserId = res.locals.candidateAuth.userId
    const cvs = await getCvs(candidateUserId)
    res.status(200).json(cvs)
}

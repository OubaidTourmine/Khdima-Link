import type { Request , Response } from "express";
import { saveCv , geCvs} from "./cv-service.js";


export async function uploadCv(req : Request , res : Response )
{
    const candidateId = res.locals.candidateId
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
    const cv = await saveCv(candidateId, req.file);

    res.status(201).json({
        id: cv.id,
        filename: cv.filename,
        sizeBytes: cv.sizeBytes,
        updatedAt: cv.updatedAt,
        isDefault: cv.isDefault
    });
}

export async function retriveCvs(req : Request , res : Response)
{
    const candidateId = res.locals.candidateId
    const cvs = await geCvs(candidateId)
    res.status(200).json(cvs)
}

import { submitApplication } from "./application-service.js";
import type { Request , Response } from "express";


export async function createApplication( req : Request , res: Response)
{
    const { jobId, cvId, applicationNote } = req.body;


    if (
        !req.body ||
        typeof req.body !== "object" ||
        Array.isArray(req.body)
    ) {
        return res.status(400).json({
            error: "Request body is required"
        });
    }
    
    if (
        applicationNote !== undefined &&
        (
            typeof applicationNote !== "string" ||
            applicationNote.length > 600
        )
    ) {
        return res.status(400).json({
            error: "Application note must be a string of at most 600 characters"
        });
    }
    const candidateId = res.locals.candidateId
    if (!Number.isInteger(jobId) || jobId <= 0) {
        return res.status(400).json({
            error: "Invalid jobId"
        })
    }

    if (!Number.isInteger(cvId) || cvId <= 0) {
        return res.status(400).json({
            error: "Invalid cvId"
        });
    }
    const application = await submitApplication(candidateId , jobId , cvId , applicationNote)
   return res.status(201).json({
        id: application.id,
        jobId: application.jobId,
        status: application.status,
        createdAt: application.createdAt
    });
}
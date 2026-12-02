import { findCvByIdAndCandidateId } from "../cvs/cv-repository.js";
import { findPublishedJob } from "../../clients/jobs-client.js";
import { createApplication } from "./application-repository.js";
import { AppError } from "../../utils/app-error.js";

export async function submitApplication(
    candidateId: number,
    jobId: number,
    cvId: number,
    applicationNote?: string  ,
) {
    const data  = {
        candidateId,
        jobId,
        cvId,
        ...(applicationNote !== undefined
        ? { applicationNote }
        : {})
    }
    const cvOfCandidant = await findCvByIdAndCandidateId(cvId , candidateId)

    if (!cvOfCandidant){
        throw new AppError(
        404,
        "CV not found or does not belong to candidate"
    );
    }

   const job = await findPublishedJob(jobId);

    if (!job) {
          throw new AppError(
        404,
        "Job not found or not available"
    );
    }

   return createApplication(data)  
}
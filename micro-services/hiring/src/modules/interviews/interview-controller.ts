import type { NextFunction, Request, Response } from "express";
import { AppError } from "../../utils/app-error.js";
import { parsePositiveIntId, validateStatusTab } from "./interview-validation.js";
import {
  getCandidateInterviewDetail,
  completeInterview as completeInterviewService,
  decideInterview as decideInterviewService,
  getRecruiterApplicationInterviewDetail,
  getRecruiterInterviewDetailById,
  listCandidateInterviews,
  listRecruiterInterviews,
  scheduleInterview as scheduleInterviewService,
  updateInterview as updateInterviewService,
} from "./interview-service.js";

export async function getMyInterviews(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const candidateId = res.locals.candidateAuth.userId;
    const tab = validateStatusTab(req.query.status);
    const response = await listCandidateInterviews(candidateId, tab);
    res.status(200).json(response);
  } catch (err) {
    next(err);
  }
}

export async function getMyInterviewById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const candidateId = res.locals.candidateAuth.userId;
    const rawId = req.params.interviewId;
    if (typeof rawId !== "string") throw new AppError(400, "Invalid interviewId");
    const interviewId = parsePositiveIntId(rawId, "interviewId");
    const detail = await getCandidateInterviewDetail(interviewId, candidateId);
    res.status(200).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function getRecruiterInterviews(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const recruiterId = res.locals.recruiterUserId;
    const tab = validateStatusTab(req.query.status);
    const response = await listRecruiterInterviews(recruiterId, tab);
    res.status(200).json(response);
  } catch (err) {
    next(err);
  }
}

export async function getRecruiterApplicationInterview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const recruiterId = res.locals.recruiterUserId;
    const rawId = req.params.applicationId;
    if (typeof rawId !== "string") throw new AppError(400, "Invalid applicationId");
    const applicationId = parsePositiveIntId(rawId, "applicationId");
    const detail = await getRecruiterApplicationInterviewDetail(applicationId, recruiterId);
    res.status(200).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function getRecruiterInterviewById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const recruiterId = res.locals.recruiterUserId;
    const rawId = req.params.interviewId;
    if (typeof rawId !== "string") throw new AppError(400, "Invalid interviewId");
    const interviewId = parsePositiveIntId(rawId, "interviewId");
    const detail = await getRecruiterInterviewDetailById(interviewId, recruiterId);
    res.status(200).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function createInterview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const recruiterId = res.locals.recruiterUserId;
    const created = await scheduleInterviewService(req.body, recruiterId);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
}

export async function patchInterview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const recruiterId = res.locals.recruiterUserId;
    const rawId = req.params.interviewId;
    if (typeof rawId !== "string") throw new AppError(400, "Invalid interviewId");
    const interviewId = parsePositiveIntId(rawId, "interviewId");
    const updated = await updateInterviewService(interviewId, req.body, recruiterId);
    res.status(200).json(updated);
  } catch (err) {
    next(err);
  }
}

export async function postCompleteInterview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const recruiterId = res.locals.recruiterUserId;
    const rawId = req.params.interviewId;
    if (typeof rawId !== "string") throw new AppError(400, "Invalid interviewId");
    const interviewId = parsePositiveIntId(rawId, "interviewId");
    const completed = await completeInterviewService(interviewId, recruiterId);
    res.status(200).json(completed);
  } catch (err) {
    next(err);
  }
}

export async function postInterviewDecision(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const recruiterId = res.locals.recruiterUserId;
    const rawId = req.params.interviewId;
    if (typeof rawId !== "string") throw new AppError(400, "Invalid interviewId");
    const interviewId = parsePositiveIntId(rawId, "interviewId");
    const decision = await decideInterviewService(interviewId, req.body, recruiterId);
    res.status(200).json(decision);
  } catch (err) {
    next(err);
  }
}

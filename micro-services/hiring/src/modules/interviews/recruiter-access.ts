import { getRecruiterCompany, listCompanyJobs, verifyRecruitingMembership } from "../../clients/jobs-client.js";
import { AppError } from "../../utils/app-error.js";
import { findAuthorizedApplication } from "../applications/application-service.js";

export async function assertCanManageApplication(
  recruiterId: string,
  application: { id: number; jobId: number },
): Promise<void> {
  const { application: current, membership } = await findAuthorizedApplication(recruiterId, application.id);
  if (current.jobId !== application.jobId || current.recruiterUserId !== recruiterId ||
      (current.recruiterMembershipId !== null && current.recruiterMembershipId !== membership.membershipId)) {
    throw new AppError(404, "Application not found");
  }
}

export async function getRecruiterAccessibleJobIds(recruiterId: string): Promise<number[]> {
  const { companyId } = await getRecruiterCompany(recruiterId);
  await verifyRecruitingMembership(companyId, recruiterId);
  const ids: number[] = [];
  const limit = 100;
  for (let page = 1; ; page++) {
    const result = await listCompanyJobs(companyId, { status: "all", search: "", page, limit });
    ids.push(...result.jobs.map(job => job.id));
    if (page * limit >= result.pagination.total) return ids;
  }
}

import "dotenv/config";
import { getRecruiterCompany, verifyCompanyJob, verifyRecruitingMembership } from "../src/clients/jobs-client.js";
import { prisma } from "../src/lib/prisma.js";
import { AppError } from "../src/utils/app-error.js";

const cutoverId = 1;
const historicalAssignments = {
    recruiterUserId: { not: null },
    recruiterMembershipId: null,
    recruiterId: null,
    candidateUserId: { not: null },
};

async function resolveBaselineMembership(jobId: number, recruiterUserId: string) {
    try {
        const { companyId } = await getRecruiterCompany(recruiterUserId);
        await verifyCompanyJob(companyId, jobId);
        const membership = await verifyRecruitingMembership(companyId, recruiterUserId);
        // Rejoins always have a join timestamp. Only pre-migration instances are eligible.
        return membership.eligibleForAssignmentBackfill ? membership : null;
    } catch (error) {
        if (error instanceof AppError && error.statusCode === 404) return null;
        throw error;
    }
}

async function run() {
    if (await prisma.assignmentBindingCutover.findUnique({ where: { id: cutoverId } })) {
        console.log("Assignment membership cutover already completed.");
        return;
    }

    let lastId = 0;
    let bound = 0;
    for (;;) {
        const applications = await prisma.application.findMany({
            where: { ...historicalAssignments, id: { gt: lastId } },
            select: { id: true, jobId: true, recruiterUserId: true },
            orderBy: { id: "asc" },
            take: 50,
        });
        if (!applications.length) break;
        const bindings: Array<{ id: number; jobId: number; recruiterUserId: string; membershipId: string; companyId: number }> = [];
        for (const application of applications) {
            if (!application.recruiterUserId) continue;
            const membership = await resolveBaselineMembership(application.jobId, application.recruiterUserId);
            if (membership) bindings.push({
                id: application.id, jobId: application.jobId, recruiterUserId: application.recruiterUserId,
                membershipId: membership.membershipId, companyId: membership.companyId,
            });
        }

        // A departure after lookup can leave a stale binding, which live checks deny permanently.
        // Compare the application identity fields so a concurrent assignment change wins.
        const applied = await prisma.$transaction(async db => {
            await db.$executeRaw`SELECT pg_advisory_xact_lock(2026121515)`;
            if (await db.assignmentBindingCutover.findUnique({ where: { id: cutoverId } })) return null;
            let count = 0;
            for (const binding of bindings) {
                count += await db.$executeRaw`
                    UPDATE "Application"
                    SET "recruiterMembershipId" = ${binding.membershipId}::uuid, "recruiterCompanyId" = ${binding.companyId}
                    WHERE id = ${binding.id} AND "jobId" = ${binding.jobId}
                        AND "recruiterUserId" = ${binding.recruiterUserId}::uuid
                        AND "recruiterMembershipId" IS NULL AND "recruiterId" IS NULL
                        AND "candidateUserId" IS NOT NULL
                `;
            }
            return count;
        });
        if (applied === null) {
            console.log("Assignment membership cutover already completed.");
            return;
        }
        bound += applied;
        lastId = applications[applications.length - 1].id;
    }
    await prisma.$transaction(async db => {
        await db.$executeRaw`SELECT pg_advisory_xact_lock(2026121515)`;
        await db.assignmentBindingCutover.upsert({ where: { id: cutoverId }, create: { id: cutoverId }, update: {} });
    });
    const unresolved = await prisma.application.count({ where: {
        recruiterUserId: { not: null }, recruiterMembershipId: null,
    } });
    console.log(`Assignment membership cutover completed. Bound ${bound}, unresolved ${unresolved}.`);
}

try {
    await run();
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
} finally {
    await prisma.$disconnect();
}

-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'SHORTLISTED' AFTER 'UNDER_REVIEW';

-- AlterTable
ALTER TABLE "Application" ADD COLUMN "recruiterId" INTEGER;

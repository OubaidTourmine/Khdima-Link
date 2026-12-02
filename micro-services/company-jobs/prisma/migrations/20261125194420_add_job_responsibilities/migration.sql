-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "responsibilities" TEXT[] DEFAULT ARRAY[]::TEXT[];

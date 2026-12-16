CREATE TYPE "CompanyRole" AS ENUM ('OWNER', 'RECRUITER');

CREATE TABLE "CompanyMember" (
    "companyId" INTEGER NOT NULL,
    "identityUserId" UUID NOT NULL,
    "role" "CompanyRole" NOT NULL,

    CONSTRAINT "CompanyMember_pkey" PRIMARY KEY ("companyId", "identityUserId")
);

ALTER TABLE "CompanyMember" ADD CONSTRAINT "CompanyMember_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

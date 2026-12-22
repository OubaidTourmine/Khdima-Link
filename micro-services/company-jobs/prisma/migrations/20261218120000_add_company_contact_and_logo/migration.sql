BEGIN;

ALTER TABLE "Company" ADD COLUMN "contactEmail" TEXT;

CREATE TABLE "CompanyLogo" (
    "companyId" INTEGER NOT NULL PRIMARY KEY,
    "mediaType" TEXT NOT NULL CHECK ("mediaType" IN ('image/png', 'image/jpeg', 'image/webp')),
    "content" BYTEA NOT NULL CHECK (octet_length("content") BETWEEN 1 AND 2097152),
    CONSTRAINT "CompanyLogo_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;

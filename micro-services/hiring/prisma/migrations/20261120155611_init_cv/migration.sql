-- CreateTable
CREATE TABLE "CV" (
    "id" SERIAL NOT NULL,
    "candidateId" INTEGER NOT NULL,
    "filename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CV_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CV_storageKey_key" ON "CV"("storageKey");

-- CreateIndex
CREATE INDEX "CV_candidateId_idx" ON "CV"("candidateId");

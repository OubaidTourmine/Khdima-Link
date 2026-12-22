-- CreateEnum
CREATE TYPE "OAuthProvider" AS ENUM ('FORTYTWO', 'google', 'GITHUB');

-- AlterTable
DROP INDEX "OAuthAccount_provider_providerUserId_key";
ALTER TABLE "OAuthAccount" ALTER COLUMN "provider" TYPE "OAuthProvider"
USING "provider"::text::"OAuthProvider";

-- AlterTable
ALTER TABLE "RefreshToken" ADD COLUMN "rememberMe" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "OAuthAccount_provider_providerUserId_key" ON "OAuthAccount"("provider", "providerUserId");

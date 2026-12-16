import { prisma } from "../src/lib/prisma.js";
import { MembershipError } from "../src/modules/memberships/membership-error.js";
import { parseCompanyId, parseIdentityUserId } from "../src/modules/memberships/membership-input.js";
import { bootstrapOwner } from "../src/modules/memberships/membership-service.js";

try {
    const args = process.argv.slice(2);
    if (args.length !== 2) throw new MembershipError(400, "Usage: npm run bootstrap:company-owner -- <company-id> <identity-user-uuid>");
    await bootstrapOwner(parseCompanyId(args[0]), parseIdentityUserId(args[1]));
    console.log("Company owner provisioned.");
} catch (error) {
    console.error(error instanceof MembershipError ? error.message : "Company owner provisioning failed.");
    process.exitCode = 1;
} finally {
    await prisma.$disconnect();
}

SELECT "identityUserId", array_agg("companyId" ORDER BY "companyId") AS "companyIds"
FROM "CompanyMember"
GROUP BY "identityUserId"
HAVING count(*) > 1
ORDER BY "identityUserId";

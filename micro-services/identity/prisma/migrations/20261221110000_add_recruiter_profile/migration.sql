CREATE TABLE "RecruiterProfile" (
    "userId" TEXT NOT NULL,
    "professionalTitle" TEXT,
    "phone" TEXT,
    "location" TEXT,

    CONSTRAINT "RecruiterProfile_pkey" PRIMARY KEY ("userId")
);

ALTER TABLE "RecruiterProfile" ADD CONSTRAINT "RecruiterProfile_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Third-party sign-in (Google, Microsoft): provider identities linked to users, and one-time codes that the web app
-- trades for a session after the provider redirect. Additive only; no tenant data (identity is global like "User").

CREATE TABLE "UserIdentity" (
  "id" TEXT PRIMARY KEY,
  "provider" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "User"("id"),
  "email" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("provider", "subject")
);
CREATE INDEX "UserIdentity_userId_idx" ON "UserIdentity"("userId");

-- Only the SHA-256 of the code is stored; a code is single-use and lives a few minutes.
CREATE TABLE "SsoLoginCode" (
  "codeHash" TEXT PRIMARY KEY,
  "provider" TEXT NOT NULL,
  "userId" TEXT REFERENCES "User"("id"),
  "failure" TEXT,
  "linked" BOOLEAN NOT NULL DEFAULT false,
  "created" BOOLEAN NOT NULL DEFAULT false,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3)
);

GRANT SELECT, INSERT, UPDATE ON "UserIdentity", "SsoLoginCode" TO app_rw;

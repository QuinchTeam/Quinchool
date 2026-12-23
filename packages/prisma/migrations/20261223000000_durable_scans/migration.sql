-- Additive so a previous API revision can still read the same tables.
ALTER TABLE "job_scraper_config"
    ADD COLUMN "activeScanId" TEXT,
    ADD COLUMN "scanDeadline" TIMESTAMP(3),
    ADD COLUMN "scanRequest" JSONB,
    ADD COLUMN "scanPrepared" JSONB,
    ADD COLUMN "scanDeviceId" TEXT,
    ADD COLUMN "scanLeaseId" TEXT,
    ADD COLUMN "scanLeaseUntil" TIMESTAMP(3);

CREATE UNIQUE INDEX "job_scraper_config_activeScanId_key" ON "job_scraper_config"("activeScanId");

CREATE TABLE "runner_device" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "pairingHash" TEXT UNIQUE,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "tokenHash" TEXT UNIQUE,
    "name" TEXT,
    "providers" TEXT[] NOT NULL,
    "lastSeenAt" TIMESTAMP(3)
);
CREATE INDEX "runner_device_userId_idx" ON "runner_device"("userId");

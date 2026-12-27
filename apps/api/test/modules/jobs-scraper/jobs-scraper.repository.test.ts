import * as assert from "node:assert/strict";
import { test } from "node:test";

import type { PrismaService } from "../../../src/core/database/prisma/prisma.service";
import { JobsScraperRepository } from "../../../src/modules/jobs-scraper/jobs-scraper.repository";
import {
  manilaDay,
  type ScannedJob,
} from "../../../src/modules/jobs-scraper/jobs-scraper.contract";

function job(overrides: Partial<ScannedJob> = {}): ScannedJob {
  return {
    classification: "MATCH",
    company: "Example",
    country: "Philippines",
    description: "Full listing description",
    employmentType: null,
    listingCreatedDate: null,
    listingUpdatedDate: null,
    level: "Unknown",
    location: "Manila",
    matchedSkills: [],
    postedAt: null,
    postedDate: manilaDay(new Date()),
    postedText: "Today",
    reviewReasons: [],
    source: "LinkedIn",
    sourceJobId: "123456",
    summary: "A job",
    title: "Engineer",
    url: "https://www.linkedin.com/jobs/view/123456",
    workMode: "Unclear",
    ...overrides,
  };
}

test("persistence reports reasons for listings filtered from a scan", async () => {
  const writes: unknown[] = [];
  const transaction = {
    jobScraperConfig: { updateMany: async () => ({ count: 1 }) },
    scrapedJob: {
      findUnique: async () => null,
      upsert: async (args: { create: unknown }) => writes.push(args.create),
    },
  };
  const prisma = {
    $transaction: async (run: (tx: typeof transaction) => unknown) =>
      run(transaction),
  };
  const repository = new JobsScraperRepository(
    prisma as unknown as PrismaService,
  );
  const result = await repository.persistScan(
    "user-id",
    "scan-id",
    new Date(),
    [
      job(),
      job({ postedDate: null }),
      job({ postedDate: manilaDay(new Date(Date.now() - 3 * 86_400_000)) }),
      job({ country: "Unknown" }),
    ],
    [],
    "lease-id",
  );

  assert.deepEqual(result, {
    savedCount: 1,
    missingDateCount: 1,
    outsideWindowCount: 1,
    unknownLocationCount: 1,
    unsupportedSourceCount: 0,
    priorDayCount: 0,
  });
  assert.equal(writes.length, 1);
});

test("a sparse repeated search preserves its saved summary and exact posting label", async () => {
  const now = new Date();
  const existing = {
    firstSeenAt: now,
    isManualClassification: false,
    isSearchResult: true,
    classification: "POTENTIAL",
    reviewReasons: ["Check the original listing before applying."],
    company: "Example",
    level: "Unknown",
    country: "Philippines",
    location: "Manila",
    workMode: "Unclear",
    postedAt: new Date(now.getTime() - 30 * 60_000),
    postedDate: new Date(`${manilaDay(now)}T00:00:00Z`),
    postedText: "Posted 30 minutes ago",
    listingCreatedDate: null,
    matchedSkills: ["TypeScript"],
    summary: "Rich summary with responsibilities and requirements",
    title: "Engineer",
    description: "Full saved description",
  };
  let update: Record<string, unknown> | undefined;
  const transaction = {
    jobScraperConfig: { updateMany: async () => ({ count: 1 }) },
    scrapedJob: {
      findUnique: async () => existing,
      upsert: async (args: { update: Record<string, unknown> }) => {
        update = args.update;
      },
    },
  };
  const prisma = {
    $transaction: async (run: (tx: typeof transaction) => unknown) =>
      run(transaction),
  };
  const repository = new JobsScraperRepository(
    prisma as unknown as PrismaService,
  );

  await repository.persistScan(
    "user-id",
    "scan-id",
    now,
    [
      job({
        classification: "POTENTIAL",
        company: "Unknown",
        reviewReasons: ["This search could not confirm employer."],
        summary: "Engineer",
        title: "Engineer",
        description: "Engineer",
        postedAt: null,
        postedText: "Today",
      }),
    ],
    [],
    "lease-id",
    undefined,
    true,
  );

  assert.equal(update?.summary, existing.summary);
  assert.equal(update?.postedText, existing.postedText);
  assert.deepEqual(update?.reviewReasons, existing.reviewReasons);
});

test("creation or update dates qualify only when original posting dates are absent", async () => {
  const today = manilaDay(new Date());
  const yesterday = manilaDay(new Date(Date.now() - 86_400_000));
  const creates: Record<string, unknown>[] = [];
  const transaction = {
    jobScraperConfig: { updateMany: async () => ({ count: 1 }) },
    scrapedJob: {
      findUnique: async () => null,
      upsert: async (args: { create: Record<string, unknown> }) => {
        creates.push(args.create);
      },
    },
  };
  const prisma = {
    $transaction: async (run: (tx: typeof transaction) => unknown) =>
      run(transaction),
  };
  const repository = new JobsScraperRepository(
    prisma as unknown as PrismaService,
  );
  const result = await repository.persistScan(
    "user-id",
    "scan-id",
    new Date(),
    [
      job({
        url: "https://www.linkedin.com/jobs/view/111",
        postedDate: null,
        postedAt: null,
        listingCreatedDate: today,
      }),
      job({
        url: "https://www.linkedin.com/jobs/view/456",
        postedDate: null,
        postedAt: null,
        listingUpdatedDate: today,
      }),
      job({
        url: "https://www.linkedin.com/jobs/view/789",
        postedDate: null,
        postedAt: null,
        listingCreatedDate: yesterday,
        listingUpdatedDate: today,
      }),
      job({
        url: "https://www.linkedin.com/jobs/view/12",
        postedDate: yesterday,
        listingCreatedDate: today,
      }),
    ],
    [],
    "lease-id",
  );

  assert.equal(result?.savedCount, 2);
  assert.equal(result?.outsideWindowCount, 2);
  assert.equal(creates.length, 2);
  assert.equal(
    (creates[0].listingCreatedDate as Date).toISOString().slice(0, 10),
    today,
  );
  assert.equal(
    (creates[1].listingUpdatedDate as Date).toISOString().slice(0, 10),
    today,
  );
  for (const created of creates) {
    assert.equal(created.postedDate, undefined);
    assert.equal(created.postedAt, undefined);
    assert.equal(created.postedText, undefined);
  }
});

test("fallback dates cannot revive a stale posting or prior-day identity", async () => {
  const now = new Date();
  const today = manilaDay(now);
  const yesterday = manilaDay(new Date(now.getTime() - 86_400_000));
  const writes: unknown[] = [];
  const transaction = {
    jobScraperConfig: { updateMany: async () => ({ count: 1 }) },
    scrapedJob: {
      findUnique: async ({
        where,
      }: {
        where: { userId_source_sourceJobId: { sourceJobId: string } };
      }) =>
        where.userId_source_sourceJobId.sourceJobId === "111"
          ? {
              firstSeenAt: now,
              postedDate: new Date(`${yesterday}T00:00:00Z`),
              postedAt: null,
              listingCreatedDate: null,
            }
          : where.userId_source_sourceJobId.sourceJobId === "222"
            ? {
                firstSeenAt: now,
                postedDate: null,
                postedAt: null,
                listingCreatedDate: new Date(`${yesterday}T00:00:00Z`),
              }
            : {
                firstSeenAt: new Date(now.getTime() - 86_400_000),
                postedDate: null,
                postedAt: null,
                listingCreatedDate: null,
              },
      upsert: async (args: { create: unknown }) => writes.push(args.create),
    },
  };
  const prisma = {
    $transaction: async (run: (tx: typeof transaction) => unknown) =>
      run(transaction),
  };
  const repository = new JobsScraperRepository(
    prisma as unknown as PrismaService,
  );
  const result = await repository.persistScan(
    "user-id",
    "scan-id",
    now,
    [
      job({
        url: "https://www.linkedin.com/jobs/view/111",
        postedDate: null,
        postedAt: null,
        listingUpdatedDate: today,
      }),
      job({
        url: "https://www.linkedin.com/jobs/view/222",
        postedDate: null,
        postedAt: null,
        listingUpdatedDate: today,
      }),
      job({
        url: "https://www.linkedin.com/jobs/view/333",
        postedDate: null,
        postedAt: null,
        listingUpdatedDate: today,
      }),
    ],
    [],
    "lease-id",
  );

  assert.equal(result?.savedCount, 0);
  assert.equal(result?.outsideWindowCount, 2);
  assert.equal(result?.priorDayCount, 1);
  assert.deepEqual(writes, []);
});

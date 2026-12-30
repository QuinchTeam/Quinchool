import * as assert from "node:assert/strict";
import { test } from "node:test";
import { observeRequest } from "@quinchool/observability/server";

import type { PrismaService } from "../../../src/core/database/prisma/prisma.service";
import { JobsScraperRepository } from "../../../src/modules/jobs-scraper/jobs-scraper.repository";
import {
  DEFAULT_JOB_SCRAPER_CONFIG,
  JOB_SOURCES,
  manilaDay,
  scanOptionsSchema,
  type ScannedJob,
} from "../../../src/modules/jobs-scraper/jobs-scraper.contract";

test("scan requests contain only server-selected boards regardless of saved preferences", async () => {
  const requests: unknown[] = [];
  const repository = new JobsScraperRepository({
    jobScraperConfig: {
      upsert: async () => ({
        ...DEFAULT_JOB_SCRAPER_CONFIG,
        sources: ["LinkedIn"],
        excludedLevels: ["Junior", "Mid", "Senior", "Lead"],
        requiredTechnologies: ["CustomDB"],
      }),
      updateMany: async ({
        data,
      }: {
        data: { scanRequest: { config: unknown } };
      }) => {
        requests.push(data.scanRequest.config);
        return { count: 1 };
      },
    },
    scrapedJob: {
      findMany: async ({ where }: { where: { source: string } }) =>
        where.source === "JobStreet"
          ? [
              {
                source: where.source,
                title: "Tech Lead – Full Stack",
                url: "https://ph.jobstreet.com/job/123",
              },
            ]
          : [],
    },
  } as unknown as PrismaService);
  for (const refresh of [false, true]) {
    await repository.startScan(
      "owner",
      "scan",
      scanOptionsSchema.parse({ discovery: "codex", refresh }),
    );
  }
  assert.deepEqual(requests, [
    { sources: JOB_SOURCES },
    { sources: ["JobStreet"] },
  ]);
});

test("only the poll that expires a scan reports the failure to Sentry", async () => {
  const scanId = "12345678-1111-4222-8333-123456789abc";
  for (const deadline of [false, true]) {
    const row = {
      ...DEFAULT_JOB_SCRAPER_CONFIG,
      activeScanId: scanId,
      scanStatus: "RUNNING",
      scanStep: "SEARCHING",
      scanStartedAt: new Date(),
      scanLeaseId: "private-lease",
      scanLeaseUntil: new Date(0),
      scanDeadline: new Date(deadline ? 0 : Date.now() + 60_000),
      scanSourceIssues: [],
    };
    let updates = 0;
    const repository = new JobsScraperRepository({
      jobScraperConfig: {
        findUnique: async () => row,
        upsert: async ({ omit }: { omit: object }) => {
          assert.deepEqual(omit, { scanRequest: true, scanPrepared: true });
          return updates
            ? { ...row, activeScanId: null, scanStatus: "FAILED" }
            : row;
        },
        updateMany: async () => ({ count: ++updates === 1 ? 1 : 0 }),
      },
    } as unknown as PrismaService);
    const reports: Error[] = [];
    const poll = () =>
      observeRequest(
        {
          service: "api",
          name: "jobs-scraper.get",
          capture: (error) => {
            reports.push(error);
            return "a".repeat(32);
          },
        },
        () => repository.getScanStatus("private-user"),
      );
    for (const result of await Promise.all([poll(), poll()])) {
      assert.equal(result.status, "FAILED");
      assert.equal(result.id, null);
    }
    assert.equal(updates, 2);
    assert.equal(reports.length, 1);
    assert.equal(
      reports[0].name,
      deadline ? "ScanDeadlineError" : "SearchLeaseExpiredError",
    );
    assert.equal(reports[0].message, "jobs-scraper.get failed");
  }
});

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
    postedText: null,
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

test("saving technologies refreshes all scores while preserving the jobs and verdicts", async () => {
  const now = new Date();
  const config = {
    ...DEFAULT_JOB_SCRAPER_CONFIG,
    requiredTechnologies: ["React"],
    roles: ["Manager"],
    excludedLevels: ["Senior"],
    excludedTechnologies: ["Docker"],
    scanSourceIssues: [],
    lastScanId: null,
  };
  const presets = [
    { id: "one", matchedSkills: ["React", "Docker", "Docker"] },
    { id: "two", matchedSkills: ["Docker", "Python"] },
  ];
  const jobs = presets.map((preset) => ({
    ...job({
      classification: "POTENTIAL",
      level: "Senior",
      workMode: "Onsite",
    }),
    ...preset,
    postedDate: now,
    firstSeenAt: now,
    lastSeenAt: now,
  }));
  const repository = new JobsScraperRepository({
    jobScraperConfig: {
      upsert: async ({ update }: { update: Partial<typeof config> }) =>
        Object.assign(config, update),
    },
    scrapedJob: {
      findMany: async () => jobs,
      groupBy: async () => [
        { classification: "POTENTIAL", _count: { _all: 2 } },
      ],
    },
  } as unknown as PrismaService);
  const before = await repository.getState("owner");
  assert.deepEqual(
    before.jobs.map((item) => item.matchPercent),
    [50, 0],
  );
  await repository.saveConfig("owner", {
    ...before.config,
    requiredTechnologies: ["React", "Docker"],
  });
  const after = await repository.getState("owner");
  assert.deepEqual(
    after.jobs.map((item) => item.matchPercent),
    [100, 50],
  );
  assert.deepEqual(after.jobs[0].preferredSkills, ["React", "Docker"]);
  assert.deepEqual(after.jobs[1].preferredSkills, ["Docker"]);
  assert.deepEqual(after.classificationCounts, before.classificationCounts);
  assert.deepEqual(jobs[0].matchedSkills, ["React", "Docker", "Docker"]);
});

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
      job({ country: "Unknown", location: "Unknown" }),
      job({ postedDate: manilaDay(new Date(Date.now() - 7 * 86_400_000)) }),
      job({ country: "Canada" }),
      job({ url: "https://www.linkedin.com/jobs/" }),
      job({ title: "  " }),
    ],
    [],
    "lease-id",
  );

  assert.deepEqual(result, {
    savedCount: 4,
    missingDateCount: 1,
    recoveredDateCount: 0,
    outsideWindowCount: 1,
    unknownLocationCount: 1,
    unsupportedSourceCount: 0,
    invalidLinkCount: 1,
    missingTitleCount: 1,
  });
  assert.equal(writes.length, 4);
});

test("only a manual decision can leave a saved job rejected", async () => {
  const writes: Array<{
    create: { classification: string; reviewReasons: string[] };
    update: { classification?: string };
  }> = [];
  const now = new Date();
  const transaction = {
    jobScraperConfig: { updateMany: async () => ({ count: 1 }) },
    scrapedJob: {
      findUnique: async () =>
        writes.length
          ? {
              firstSeenAt: now,
              isManualClassification: true,
              classification: "REJECTED",
            }
          : null,
      upsert: async (args: (typeof writes)[number]) => writes.push(args),
    },
  };
  const repository = new JobsScraperRepository({
    $transaction: async (run: (tx: typeof transaction) => unknown) =>
      run(transaction),
  } as unknown as PrismaService);
  await repository.persistScan(
    "user-id",
    "scan-id",
    now,
    [
      job({
        classification: "REJECTED",
        reviewReasons: [
          "The listing does not describe a coding role.",
          "Check the original listing before applying.",
        ],
      }),
      job({ url: "https://www.linkedin.com/jobs/view/123457" }),
    ],
    [],
    "lease-id",
  );
  assert.equal(writes[0].create.classification, "POTENTIAL");
  assert.deepEqual(writes[0].create.reviewReasons, [
    "Check the original listing before applying.",
  ]);
  assert.equal(writes[0].update.classification, "POTENTIAL");
  assert.equal(writes[1].update.classification, undefined);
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

test("updates take precedence over creation dates when a posting day is missing", async () => {
  const today = manilaDay(new Date());
  const old = manilaDay(new Date(Date.now() - 7 * 86_400_000));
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
        listingCreatedDate: old,
        listingUpdatedDate: today,
      }),
      job({
        url: "https://www.linkedin.com/jobs/view/12",
        postedDate: old,
        listingCreatedDate: today,
      }),
    ],
    [],
    "lease-id",
  );

  assert.equal(result?.savedCount, 3);
  assert.equal(result?.outsideWindowCount, 1);
  assert.equal(creates.length, 3);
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

test("new details can enrich a prior-day lead without reviving a stale posting", async () => {
  const now = new Date();
  const today = manilaDay(now);
  const weekAgo = manilaDay(new Date(now.getTime() - 7 * 86_400_000));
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
              postedDate: new Date(`${weekAgo}T00:00:00Z`),
              postedAt: null,
              listingCreatedDate: null,
            }
          : where.userId_source_sourceJobId.sourceJobId === "222"
            ? {
                firstSeenAt: now,
                postedDate: null,
                postedAt: null,
                listingCreatedDate: new Date(`${weekAgo}T00:00:00Z`),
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

  assert.equal(result?.savedCount, 2);
  assert.equal(result?.outsideWindowCount, 1);
  assert.equal(writes.length, 2);
});

test("details are read only for a job owned by the session", async () => {
  const repository = new JobsScraperRepository({
    scrapedJob: {
      findFirst: async (query: unknown) => {
        assert.deepEqual(query, {
          where: { userId: "owner", id: "lead" },
          select: { description: true },
        });
        return null;
      },
    },
  } as unknown as PrismaService);
  assert.equal(await repository.getJobDetails("owner", "lead"), null);
});

test("undated records gain a verified date without losing richer data or manual verdicts", async () => {
  const old = new Date(Date.now() - 86_400_000);
  const existing = {
    ...job({
      postedDate: null,
      postedText: "2 hours ago",
      classification: "MATCH",
      matchedSkills: ["Java"],
    }),
    isManualClassification: true,
    isSearchResult: true,
    firstSeenAt: old,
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
  const repository = new JobsScraperRepository({
    $transaction: (run: (tx: typeof transaction) => unknown) =>
      run(transaction),
  } as unknown as PrismaService);
  const result = await repository.persistScan(
    "owner",
    "scan",
    new Date(),
    [
      job({
        classification: "POTENTIAL",
        postedDate: manilaDay(old),
        postedText: manilaDay(old),
        company: "Unknown",
        location: "Unknown",
        description: "Title: Engineer",
        summary: "Engineer",
        matchedSkills: ["Rust"],
      }),
    ],
    [],
    "lease",
    undefined,
    true,
  );
  assert.equal(result?.recoveredDateCount, 1);
  assert.ok(update);
  assert.equal(update.classification, undefined);
  assert.equal(update.firstSeenAt, undefined);
  assert.equal(update.company, existing.company);
  assert.equal(update.location, existing.location);
  assert.equal(update.summary, existing.summary);
  assert.deepEqual(
    new Set(update.matchedSkills as string[]),
    new Set(["Java", "Rust"]),
  );
  assert.equal(
    (update.postedDate as Date).toISOString().slice(0, 10),
    manilaDay(old),
  );
  assert.equal(update.postedText, manilaDay(old));
  assert.match(String(update.description), /Full listing description/);
});

test("an old posting date only updates a previously undated job with that same owner and board ID", async () => {
  const transaction = {
    jobScraperConfig: { updateMany: async () => ({ count: 1 }) },
    scrapedJob: {
      updateMany: async (query: { where: unknown }) => {
        assert.deepEqual(query.where, {
          userId: "owner",
          source: "LinkedIn",
          sourceJobId: "123456",
          postedDate: null,
          postedAt: null,
        });
        return { count: 1 };
      },
    },
  };
  const repository = new JobsScraperRepository({
    $transaction: (run: (tx: typeof transaction) => unknown) =>
      run(transaction),
  } as unknown as PrismaService);
  const result = await repository.persistScan(
    "owner",
    "scan",
    new Date(),
    [],
    [],
    "lease",
    undefined,
    true,
    [
      {
        source: "LinkedIn",
        url: job().url,
        postedDate: "2020-04-03",
        postedText: "Apr 3, 2020",
      },
    ],
  );
  assert.equal(result?.recoveredDateCount, 1);
  assert.equal(result?.savedCount, 0);
});

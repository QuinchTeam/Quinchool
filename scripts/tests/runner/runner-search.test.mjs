import assert from "node:assert/strict";
import test from "node:test";
import {
  detailHost,
  discoverBoards,
  SearchError,
  searchAgents,
  searchListings,
  searchPrompt,
} from "../../runner/runner-search.mjs";

test("discovery uses selected boards and omits unrelated fields", () => {
  const prompt = searchPrompt({
    roles: ["Developer"],
    sources: ["JobStreet"],
    token: "private",
  });
  assert.match(prompt, /ph\.jobstreet\.com\/job/);
  assert.doesNotMatch(prompt, /linkedin|private/);
  assert.throws(() =>
    searchPrompt({ roles: ["Developer"], sources: ["unknown"] }),
  );
});

test("require a completed search and keep only bounded HTTPS results", () => {
  const results = {
    listings: [
      {
        url: "https://ph.jobstreet.com/job/123",
        title: "Junior Developer",
        snippet: "Remote",
      },
      { url: "https://ph.jobstreet.com/job/456", title: "Software Engineer" },
      { url: "javascript:void(0)", title: "Bad", snippet: "Invalid" },
    ],
  };
  assert.throws(() => searchListings("", results));
  const events = JSON.stringify({
    type: "item.completed",
    item: { type: "web_search" },
  });
  assert.deepEqual(searchListings(events, results).results, [
    {
      url: "https://ph.jobstreet.com/job/123",
      content: "Title: Junior Developer\nRemote",
    },
    {
      url: "https://ph.jobstreet.com/job/456",
      content: "Title: Software Engineer",
    },
  ]);
  assert.deepEqual(searchListings(events, { listings: [] }).results, []);
});

test("separate searches preserve successes and leave dates to the grader", async () => {
  const prompts = [];
  const criteria = {
    roles: ["custom narrow title"],
    sources: ["LinkedIn", "JobStreet", "OnlineJobs.ph"],
    timeRange: "TODAY",
    philippinesWorkModes: ["Remote"],
  };
  const result = await discoverBoards(
    criteria,
    async (input) => {
      prompts.push(searchPrompt(input));
      if (input.sources[0] === "JobStreet") throw new Error("Timeout");
      return { results: [{ url: input.sources[0] }], searches: 1, returned: 1 };
    },
    new AbortController().signal,
  );
  assert.equal(prompts.length, 3);
  assert.match(
    prompts[0],
    /site:linkedin\.com\/jobs\/view\/ .*software engineer.*Philippines/,
  );
  assert.doesNotMatch(prompts[0], /jobstreet|TODAY|custom narrow title/);
  for (const prompt of prompts) {
    assert.match(prompt, /frontend.*backend.*full stack/);
    assert.match(prompt, /AI engineer.*forward deployed/);
    assert.match(prompt, /Philippines/);
  }
  assert.deepEqual(
    result.listings.map((l) => l.url),
    ["LinkedIn", "OnlineJobs.ph"],
  );
  assert.equal(result.stats[1].failed, true);
});

const criteria = {
  roles: ["Full Stack Developer"],
  sources: ["OnlineJobs.ph"],
};
const url = "https://www.onlinejobs.ph/jobseekers/job/developer-123";
const hit = { url, content: "Title: Full Stack Developer\nOriginal snippet" };
const batch = (...results) => ({
  results,
  searches: 1,
  returned: results.length,
});

test("page reads are limited to the verified board and job ID during detail lookup", () => {
  const query = {
    sources: ["LinkedIn"],
    targets: [
      {
        id: "123",
        url: "https://ph.linkedin.com/jobs/view/frontend-123?trackingId=abc",
        title: "Frontend",
      },
    ],
  };
  assert.equal(detailHost(query), "www.linkedin.com");
  assert.equal(detailHost({ sources: query.sources }), undefined);
  assert.equal(detailHost({ ...query, dateOnly: true }), undefined);
  const prompt = searchPrompt(query);
  assert.match(prompt, /complete visible job description/);
  assert.match(prompt, /www\.linkedin\.com\/jobs\/view\/frontend-123/);
  assert.doesNotMatch(prompt, /trackingId/);
  for (const invalid of [
    "https://www.linkedin.com/jobs/view/frontend-124",
    "https://www.linkedin.com/jobs/view/bad%2Fpath-123",
    "https://www.linkedin.com.example.org/jobs/view/frontend-123",
    "https://ph.jobstreet.com/job/123",
  ])
    assert.throws(() =>
      searchPrompt({
        ...query,
        targets: [{ ...query.targets[0], url: invalid }],
      }),
    );
});

test("a completed fetch can supply a long description only on a targeted detail pass", () => {
  const query = {
    ...criteria,
    targets: [{ url, title: "Developer", id: "123" }],
  };
  const events = [
    {
      type: "assistant",
      message: {
        content: [
          { type: "tool_use", name: "WebFetch", id: "x", input: { url } },
        ],
      },
    },
    {
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: "x" }] },
    },
    {
      type: "result",
      structured_output: {
        listings: [
          {
            url,
            title: "Developer",
            snippet:
              "x".repeat(9500) +
              "\nReact, Redis and TypeScript\n" +
              "y".repeat(25000) +
              "\nPosted: 2026-12-27\nLocation: Manila",
          },
        ],
      },
    },
  ]
    .map((event) => JSON.stringify(event))
    .join("\n");
  const result = searchListings(events, undefined, "claude", undefined, query);
  const content = result.results[0].content;
  assert.equal(content.length, 30_000);
  assert.match(
    content,
    /^Title: Developer\nPosted: 2026-12-27\nLocation: Manila/,
  );
  assert.match(content, /React, Redis and TypeScript/);
  assert.throws(() => searchListings(events, undefined, "claude"));
  assert.throws(() =>
    searchListings(
      events.replace("developer-123", "developer-456"),
      undefined,
      "claude",
      undefined,
      query,
    ),
  );
  assert.throws(() =>
    searchListings(events, undefined, "claude", undefined, {
      ...query,
      dateOnly: true,
    }),
  );
});

test("Antigravity page reads cannot substitute for discovery or date searches", () => {
  const query = {
    ...criteria,
    targets: [{ url, title: "Developer", id: "123" }],
  };
  const events = [
    {
      event: "step_update",
      step_update: { state: "DONE", step_type: "tool", tool_name: "read_url" },
    },
    {
      event: "result",
      result: {
        status: "SUCCESS",
        structured_output: {
          listings: [{ url, title: "Developer", snippet: "K8s" }],
        },
      },
    },
  ]
    .map((event) => JSON.stringify(event))
    .join("\n");
  const result = searchListings(events, undefined, "agy", undefined, query);
  assert.match(result.results[0].content, /K8s/);
  assert.throws(() => searchListings(events, undefined, "agy"));
  assert.throws(() =>
    searchListings(events, undefined, "agy", undefined, {
      ...query,
      dateOnly: true,
    }),
  );
});

test("enrich only the same job on the same board and keep the original snippet", async () => {
  const result = await discoverBoards(
    criteria,
    async (input) => {
      if (!input.targets) return batch(hit);
      assert.match(searchPrompt(input), /123/);
      return batch(
        {
          url: url + "?source=search",
          content: "Title: Developer\nEmployment type: Full Time\nReact",
        },
        { url: url + "4", content: "Title: Other\nWrong job" },
        {
          url: "https://ph.jobstreet.com/job/123",
          content: "Title: Other\nWrong board",
        },
      );
    },
    new AbortController().signal,
  );
  assert.equal(result.stats[0].enriched, 1);
  assert.deepEqual(result.listings, [
    {
      url,
      content:
        "Title: Full Stack Developer\nEmployment type: Full Time\nReact\nOriginal snippet",
    },
  ]);
});

test("failed detail searches leave discovery intact", async () => {
  const result = await discoverBoards(
    criteria,
    async (input) => {
      if (input.targets) throw new Error("Timeout");
      return batch(hit);
    },
    new AbortController().signal,
  );
  assert.equal(result.stats[0].enrichmentFailed, true);
  assert.deepEqual(result.listings, [hit]);
});

test("refresh looks up saved IDs without broad discovery", async () => {
  const targets = [
    { source: "OnlineJobs.ph", url, title: "Full Stack Developer" },
  ];
  const result = await discoverBoards(
    { ...criteria, targets },
    async (input) => {
      assert.equal(input.targets[0].id, "123");
      return batch(hit);
    },
    new AbortController().signal,
  );
  assert.deepEqual(result.listings, [hit]);
  assert.equal(result.stats[0].searches, 1);
});

test("Manila midnight advances the query and date instructions", () => {
  const prompt = searchPrompt({
    ...criteria,
    scannedAt: "2026-12-23T16:00:00Z",
  });
  assert.match(prompt, /2026-12-18 through 2026-12-24/);
  for (const query of JSON.parse(prompt.split("\n").at(-1)))
    assert.match(query, /after:2026-12-17/);
  assert.doesNotMatch(prompt, /Include older/);
});

test("OnlineJobs.ph lead searches allow missing location evidence", () => {
  const prompt = searchPrompt({ ...criteria, broaden: true });
  assert.match(prompt, /Location evidence is optional for OnlineJobs\.ph/);
  assert.match(prompt, /original Posted on/);
  for (const query of JSON.parse(prompt.split("\n").at(-1))) {
    assert.doesNotMatch(query, /Philippines/);
  }
});

test("JobStreet reads indexed Philippine result cards without restricting the page date", async () => {
  const input = { sources: ["JobStreet"] };
  const prompt = searchPrompt(input);
  assert.match(prompt, /Location evidence is optional for JobStreet/);
  assert.match(prompt, /ph\.jobstreet\.com\/fullstack-jobs/);
  assert.match(
    prompt,
    /Keep the title and individual link even if there is no date/,
  );
  for (const query of JSON.parse(prompt.split("\n").at(-1))) {
    assert.match(query, /^site:ph\.jobstreet\.com /);
    assert.doesNotMatch(query, /Philippines|Manila|after:/);
  }
  const result = await searchAgents(
    input,
    ["codex"],
    async (_, query) =>
      query.targets
        ? batch()
        : batch(
            ...["sg", "other.ph", "ph"].map((host, index) => ({
              url: "https://" + host + ".jobstreet.com/job/" + index,
              content: "Title: Developer\nPosted: 2026-12-26",
            })),
          ),
    new AbortController().signal,
  );
  assert.deepEqual(
    result.listings.map((job) => job.url),
    ["https://ph.jobstreet.com/job/2"],
  );
});

test("JobStreet broadens a sparse dated search and enriches every level by ID", async () => {
  const base = "https://ph.jobstreet.com/job/";
  const titles = [
    "Senior Full-Stack Developer",
    "Sr. Software Engineer",
    "Fullstack Java Developer - VueJS & React",
    ".Net Developer (SQL)",
    "Tech Lead – Full Stack",
    "Mid Web Developer",
    "Junior Programmer",
  ];
  const cards = titles.map((title, i) => ({
    url: base + (100 + i) + "?origin=cardTitle&type=standard",
    content:
      "Title: " +
      title +
      (i ? "\nPosting age: 57m ago" : "\nPosted: 2026-12-29"),
  }));
  const prompts = [];
  const result = await searchAgents(
    {
      sources: ["JobStreet"],
      roles: ["personal role"],
      includedLevels: ["personal level"],
      excludedLevels: ["Senior", "Lead", "Mid", "Junior"],
      excludedTechnologies: ["personal stack"],
      scannedAt: "2026-12-29T07:23:00Z",
    },
    ["codex"],
    async (_, query) => {
      prompts.push(searchPrompt(query));
      if (query.targets)
        return batch(
          ...query.targets.map(({ url, title, id }) => ({
            url,
            content:
              "Title: " +
              title +
              "\nCompany: Company " +
              id +
              "\nPosted: 2026-12-29",
          })),
        );
      if (query.broaden)
        return batch(...cards, {
          url: "https://ph.jobstreet.com/fullstack-jobs",
          content: "Title: Category",
        });
      return batch(cards[0]);
    },
    new AbortController().signal,
  );
  assert.deepEqual(
    result.stats[0].attempts.map((attempt) => attempt.phase),
    ["initial", "broaden", "details"],
  );
  assert.match(prompts[1], /\.NET developer.*Java developer.*VueJS.*tech lead/);
  for (const prompt of prompts)
    assert.doesNotMatch(prompt, /personal |excludedLevels|includedLevels/);
  assert.equal(result.listings.length, titles.length);
  for (const [index, title] of titles.entries()) {
    const id = 100 + index;
    const row = result.listings.find((job) => job.url === base + id);
    assert.equal(row.content.split("\n")[0], "Title: " + title);
    assert.ok(row.content.includes("Company: Company " + id));
  }
});

test("a JobStreet timeout gets one short search and can still enrich its links", async () => {
  const link = "https://ph.jobstreet.com/job/123";
  const result = await searchAgents(
    { sources: ["JobStreet"], scannedAt: "2026-12-29T07:23:00Z" },
    ["codex"],
    async (_, query) => {
      if (query.targets) {
        return batch({
          url: link,
          content:
            "Title: Sr. Software Engineer\nCompany: NCS Philippines\nPosted: 2026-12-29",
        });
      }
      if (!query.broaden) throw new SearchError("timeout", 3);
      const prompt = searchPrompt(query);
      assert.equal(JSON.parse(prompt.split("\n").at(-1)).length, 2);
      assert.match(prompt, /2026-12-23 through 2026-12-29/);
      return batch({ url: link, content: "Title: Sr. Software Engineer" });
    },
    new AbortController().signal,
  );
  assert.deepEqual(
    result.stats[0].attempts.map(({ phase, outcome }) => [phase, outcome]),
    [
      ["initial", "timeout"],
      ["broaden", "success"],
      ["details", "success"],
    ],
  );
  assert.equal(result.stats[0].failed, false);
  assert.match(result.listings[0].content, /Company: NCS Philippines/);
});

test("JobStreet limits timeout retries and leaves CLI errors and deadlines alone", async () => {
  for (const outcome of ["timeout", "cli-error", "deadline"]) {
    const result = await searchAgents(
      { sources: ["JobStreet"] },
      ["codex"],
      async () => {
        throw new SearchError(outcome);
      },
      new AbortController().signal,
    );
    assert.equal(
      result.stats[0].attempts.length,
      outcome === "timeout" ? 2 : 1,
    );
    assert.equal(result.listings, null);
  }
});

test("a full undated LinkedIn batch also looks for indexed cards with matching IDs", async () => {
  const leads = Array.from({ length: 14 }, (_, id) => ({
    url: "https://www.linkedin.com/jobs/view/developer-" + id,
    content: "Title: Developer\nLocation: Cebu",
  }));
  const result = await searchAgents(
    { sources: ["LinkedIn"] },
    ["codex"],
    async (_, query) => {
      if (query.targets) return batch();
      if (!query.broaden) return batch(...leads);
      const prompt = searchPrompt(query);
      assert.match(prompt, /job-search-card__listdate/);
      const queries = JSON.parse(prompt.split("\n").at(-1));
      assert.ok(
        queries.every((q) => q.startsWith("site:ph.linkedin.com/jobs/ ")),
      );
      return batch({
        url: "https://ph.linkedin.com/jobs/view/3",
        content: "Title: Developer\nPosted: 2026-12-26",
      });
    },
    new AbortController().signal,
  );
  assert.equal(result.listings.length, 14);
  assert.deepEqual(
    result.listings.filter((lead) => lead.content.includes("Posted:")),
    [
      {
        ...leads[3],
        content: "Title: Developer\nPosted: 2026-12-26\nLocation: Cebu",
      },
    ],
  );
});

test("Claude and Antigravity require search activity and a final result", () => {
  const structured_output = {
    listings: [{ url, title: "Developer", snippet: "Posted: 2026-12-24" }],
  };
  for (const [provider, events] of [
    [
      "claude",
      [
        {
          type: "assistant",
          message: {
            content: [{ type: "tool_use", name: "WebSearch", id: "x" }],
          },
        },
        {
          type: "user",
          message: { content: [{ type: "tool_result", tool_use_id: "x" }] },
        },
        { type: "result", structured_output },
      ],
    ],
    [
      "agy",
      [
        {
          event: "step_update",
          step_update: {
            state: "DONE",
            step_type: "tool",
            tool_name: "search_web",
          },
        },
        { event: "result", result: { status: "SUCCESS", structured_output } },
      ],
    ],
  ]) {
    const log = events.map((e) => JSON.stringify(e)).join("\n");
    assert.equal(searchListings(log, undefined, provider).results[0].url, url);
    assert.throws(() =>
      searchListings(JSON.stringify(events.at(-1)), undefined, provider),
    );
  }
});

test("combine duplicate IDs across agents and isolate one agent failing", async () => {
  const result = await searchAgents(
    criteria,
    ["codex", "claude", "agy"],
    async (provider, input) => {
      if (provider === "codex") throw new Error("offline");
      if (input.targets) return batch();
      return batch(
        provider === "agy"
          ? {
              url: url + "?source=other",
              content: "Title: Developer\nPosted: 2026-12-24",
            }
          : { ...hit },
      );
    },
    new AbortController().signal,
  );
  assert.equal(result.listings.length, 1);
  assert.match(result.listings[0].content, /Posted: 2026-12-24/);
  assert.deepEqual(result.stats[0].failedProviders, ["codex"]);
});

test("retry a board with only category URLs, then try dates separately", async () => {
  const calls = [];
  const result = await searchAgents(
    criteria,
    ["codex"],
    async (_, input) => {
      calls.push(input);
      if (input.broaden) {
        assert.doesNotMatch(searchPrompt(input), /after:/);
        return batch(hit);
      }
      if (input.dateOnly)
        return batch({ url, content: "Title: Developer\nPosted: 24 Dec 2026" });
      if (input.targets)
        return batch({
          url,
          content: "Title: Developer\nUpdated: 24 Dec 2026",
        });
      return batch({
        url: "https://www.onlinejobs.ph/jobseekers/jobsearch",
        content: "Category",
      });
    },
    new AbortController().signal,
  );
  assert.equal(calls.length, 4);
  assert.match(result.listings[0].content, /Posted: 24 Dec 2026/);
  assert.match(result.listings[0].content, /Updated: 24 Dec 2026/);
});

test("late date lookups survive a full-length job description", async () => {
  const result = await searchAgents(
    criteria,
    ["codex"],
    async (_, input) => {
      if (!input.targets) return batch(hit);
      if (input.dateOnly)
        return batch({ url, content: "Title: Developer\nPosted: 2026-12-24" });
      return batch({
        url,
        content: "Title: Developer\nTechnologies: React\n" + "a".repeat(29_960),
      });
    },
    new AbortController().signal,
  );
  const text = result.listings[0].content;
  assert.ok(text.length <= 30_000);
  assert.match(text, /Posted: 2026-12-24/);
  assert.match(text, /Technologies: React/);
  assert.ok(text.includes("a".repeat(29_000)));
});

test("later agents receive only unresolved IDs and dates survive long excerpts", async () => {
  const second = { url: url + "4", content: hit.content };
  const result = await searchAgents(
    criteria,
    ["codex", "claude"],
    async (provider, input) => {
      if (!input.targets) return batch(hit, second);
      if (provider === "codex")
        return batch(
          { url, content: "Title: Developer\nPosted: 2026-12-24" },
          { url: second.url, content: "Title: Developer\n" + "a".repeat(3900) },
        );
      assert.deepEqual(
        input.targets.map((t) => t.id),
        ["1234"],
      );
      return batch({
        url: second.url,
        content: "Title: Developer\nDate Posted: Dec 24, 2026",
      });
    },
    new AbortController().signal,
  );
  assert.equal(result.listings.length, 2);
  const enriched = result.listings.find(
    (row) => row.url === second.url,
  ).content;
  assert.match(enriched, /Date Posted: Dec 24, 2026/);
  assert.ok(
    enriched.indexOf("Date Posted: Dec 24, 2026") <
      enriched.indexOf("a".repeat(50)),
  );
});

test("keep age and snapshot together, separate from update dates", () => {
  const result = searchListings(
    JSON.stringify({ type: "item.completed", item: { type: "web_search" } }),
    {
      listings: [
        {
          url,
          title: "Developer",
          snippet: "React",
          posted: "",
          updated: "2026-12-24",
          age: "45 minuto nakalipas",
          capturedAt: "2026-12-24T10:00:00+08:00",
        },
      ],
    },
  );
  const { content } = result.results[0];
  assert.match(
    content,
    /Posting age: 45 minuto nakalipas \| Snapshot: 2026-12-24T10:00:00\+08:00/,
  );
  assert.doesNotMatch(content, /^Posted:/m);
});

test("date-only search queries include the exact board job ID", () => {
  for (const [source, jobUrl] of [
    ["LinkedIn", "https://www.linkedin.com/jobs/view/frontend-123"],
    ["JobStreet", "https://ph.jobstreet.com/job/123"],
    ["OnlineJobs.ph", url],
  ]) {
    const prompt = searchPrompt({
      sources: [source],
      scannedAt: "2026-12-26T03:00:00Z",
      dateOnly: true,
      targets: [{ id: "123", url: jobUrl, title: "Frontend Developer" }],
    });
    assert.match(prompt, /site:\S+ inurl:123\b/);
    assert.match(prompt, /exact same board and numeric job ID/);
  }
});

test("partial timeout attempts keep safe telemetry and later provider results", async () => {
  const reports = [];
  const result = await searchAgents(
    { ...criteria, sources: ["OnlineJobs.ph"] },
    ["codex", "claude"],
    async (provider) => {
      if (provider === "codex") throw new SearchError("timeout", 2);
      return batch({
        ...hit,
        content: "Title: Full Stack Developer\nPosted: 2026-12-26",
      });
    },
    new AbortController().signal,
    (source, attempt) => reports.push({ source, ...attempt }),
  );

  assert.equal(result.listings.length, 1);
  assert.deepEqual(result.stats[0].failedProviders, ["codex"]);
  assert.equal(result.stats[0].searches, 4);
  assert.equal(reports[0].outcome, "timeout");
  assert.equal(reports[0].searches, 2);
  assert.equal(reports[1].outcome, "success");
  assert.equal(reports.length, 3);
  for (const report of reports) {
    assert.equal(report.source, "OnlineJobs.ph");
    assert.equal(typeof report.durationMs, "number");
    assert.equal("url" in report, false);
    assert.equal("title" in report, false);
  }
});

test("broaden an underfilled board while preserving undated leads", async () => {
  const second = {
    url: "https://www.onlinejobs.ph/jobseekers/job/frontend-456",
    content: "Title: Frontend Developer\nNo posting date in this excerpt",
  };
  const result = await searchAgents(
    { ...criteria, sources: ["OnlineJobs.ph"] },
    ["codex"],
    async (_, input) => {
      if (input.broaden) return batch(second);
      if (input.targets)
        return batch(
          {
            ...hit,
            content: "Title: Full Stack Developer\nPosted: 2026-12-26",
          },
          {
            ...second,
            content: "Title: Frontend Developer\nPosted: 2026-12-26",
          },
        );
      return batch(hit);
    },
    new AbortController().signal,
  );

  assert.equal(result.listings.length, 2);
  assert.equal(
    result.listings.some((row) => row.url === second.url),
    true,
  );
});

test("JobStreet apply URLs enrich and normalize to the same job ID", async () => {
  const applyUrl = "https://ph.jobstreet.com/job/123/apply";
  const result = await searchAgents(
    { ...criteria, sources: ["JobStreet"] },
    ["codex"],
    async (_, input) => {
      if (input.targets)
        return batch({
          url: applyUrl,
          content: "Title: Developer\nCompany: Example",
        });
      return batch({
        url: applyUrl,
        content: "Title: Developer\nPosted: 2026-12-26",
      });
    },
    new AbortController().signal,
  );

  assert.deepEqual(result.listings, [
    {
      url: "https://ph.jobstreet.com/job/123",
      content: "Title: Developer\nPosted: 2026-12-26\nCompany: Example",
    },
  ]);
});

test("category links and duplicates do not use the board's listing allowance", async () => {
  const listings = Array.from({ length: 30 }, () => ({
    url: "https://ph.jobstreet.com/developer-jobs",
    title: "Developer jobs",
    snippet: "Location: Cebu",
  }));
  const link = { ...listings[0], url: "https://ph.jobstreet.com/job/789" };
  const result = await searchAgents(
    { sources: ["JobStreet"] },
    ["codex"],
    async (_, input) => {
      if (input.targets) return batch();
      return searchListings(
        JSON.stringify({
          type: "item.completed",
          item: { type: "web_search" },
        }),
        { listings: [...listings, link, { ...link, posted: "2026-12-26" }] },
      );
    },
    new AbortController().signal,
  );
  assert.equal(result.listings.length, 1);
  assert.match(result.listings[0].content, /Posted: 2026-12-26/);
  const initial = result.stats[0].attempts[0];
  assert.equal(initial.skippedCount, 30);
  assert.equal(initial.duplicateCount, 1);
  assert.equal(initial.postingLabelCount, 1);
});

test("date lookup reaches all 30 leads in batches after eight detail targets", async () => {
  const leads = Array.from({ length: 30 }, (_, index) => {
    const id = String(100 + index);
    return {
      url: `https://www.onlinejobs.ph/jobseekers/job/developer-${id}`,
      content: `Title: Developer ${id}\nLocation: Manila`,
    };
  });
  const detailBatches = [];
  const dateBatches = [];
  const result = await searchAgents(
    { ...criteria, sources: ["OnlineJobs.ph"] },
    ["codex"],
    async (_, input) => {
      if (!input.targets) return batch(...leads);
      if (!input.dateOnly) {
        detailBatches.push(input.targets.map((target) => target.id));
        return batch(
          ...input.targets.map((target) => ({
            url: target.url,
            content: `Title: ${target.title}\nPosted: 2026-12-26`,
          })),
        );
      }
      const ids = input.targets.map((target) => target.id);
      dateBatches.push(ids);
      const rows = input.targets.map((target, index) => ({
        url: target.url,
        content: `Title: ${target.title}\n${index % 2 ? "Updated" : "Created"}: 2026-12-24`,
      }));
      if (dateBatches.length === 1)
        rows.push({
          url: "https://www.onlinejobs.ph/jobseekers/job/wrong-999",
          content: "Title: Other\nCreated: 2026-12-24",
        });
      return batch(...rows);
    },
    new AbortController().signal,
  );

  assert.equal(result.listings.length, 30);
  assert.deepEqual(
    detailBatches.map((targets) => targets.length),
    [8],
  );
  assert.deepEqual(
    dateBatches.map((targets) => targets.length),
    [8, 8, 6],
  );
  assert.equal(new Set(dateBatches.flat()).size, 22);
  assert.equal(
    dateBatches.flat().some((id) => detailBatches[0].includes(id)),
    false,
  );
  const dateAttempts = result.stats[0].attempts.filter(
    (attempt) => attempt.phase === "dates",
  );
  assert.equal(dateAttempts[0].offTargetIdCount, 1);
  assert.equal(dateAttempts[0].postingLabelCount, 0);
  assert.equal(dateAttempts[0].createdDateCount, 4);
  assert.equal(dateAttempts[0].updatedDateCount, 4);
});

test("keep posted, created, and updated dates distinct in the result", () => {
  const result = searchListings(
    JSON.stringify({ type: "item.completed", item: { type: "web_search" } }),
    {
      listings: [
        {
          url,
          title: "Developer",
          snippet: "React",
          posted: "2026-12-26",
          created: "2026-12-20",
          updated: "2026-12-28",
          age: "",
          capturedAt: "",
        },
      ],
    },
  );

  for (const line of [
    "Posted: 2026-12-26",
    "Created: 2026-12-20",
    "Updated: 2026-12-28",
  ])
    assert.match(result.results[0].content, new RegExp(line));
});

test("date phase diagnostics distinguish invalid and anchored ages", async () => {
  const rows = [
    {
      url,
      content: "Title: Developer\nPosting age: 3 hours ago",
    },
    {
      url: url + "1",
      content:
        "Title: Developer\nPosting age: 2 hours ago | Snapshot: 2026-12-26T10:00:00+08:00",
    },
    {
      url: url + "2",
      content: "Title: Developer\nPosted: 2026-02-31",
    },
    { url: url + "3", content: "Title: Developer\nReact" },
  ];
  const result = await searchAgents(
    { ...criteria, sources: ["OnlineJobs.ph"] },
    ["codex"],
    async (_, input) => {
      if (!input.targets) return batch(...rows);
      return batch(
        ...input.targets.map((target) => ({
          url: target.url,
          content: `Title: ${target.title}\nPosted: 2026-12-26`,
        })),
      );
    },
    new AbortController().signal,
  );

  const initial = result.stats[0].attempts[0];
  assert.equal(initial.anchoredAgeCount, 1);
  assert.equal(initial.unanchoredAgeCount, 1);
  assert.equal(initial.invalidDateCount, 1);
  assert.equal(initial.noRecognizableDateCount, 1);
});

test("detail and date batch failures leave later bounded date batches usable", async () => {
  const leads = Array.from({ length: 17 }, (_, index) => ({
    url: `https://www.onlinejobs.ph/jobseekers/job/developer-${200 + index}`,
    content: `Title: Developer ${index}\nLocation: Manila`,
  }));
  const dateBatches = [];
  let detailFailed = false;
  const result = await discoverBoards(
    { sources: ["OnlineJobs.ph"] },
    async (input) => {
      if (!input.targets) return batch(...leads);
      if (!input.dateOnly) {
        detailFailed = true;
        throw new Error("detail unavailable");
      }
      dateBatches.push(input.targets.map((target) => target.id));
      if (dateBatches.length === 1) throw new Error("date batch unavailable");
      return batch(
        ...input.targets.map((target) => ({
          url: target.url,
          content: `Title: ${target.title}\nCreated: 2026-12-24`,
        })),
      );
    },
    new AbortController().signal,
  );

  assert.equal(detailFailed, true);
  assert.deepEqual(
    dateBatches.map((targets) => targets.length),
    [8, 8, 1],
  );
  assert.equal(new Set(dateBatches.flat()).size, 17);
  assert.equal(result.listings.length, 17);
  assert.equal(
    result.listings.filter((row) => row.content.includes("Created:")).length,
    9,
  );
  assert.equal(result.stats[0].enrichmentFailed, true);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  discoverBoards,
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
  assert.match(prompt, /posted on 2026-12-24/);
  assert.match(prompt, /after:2026-12-23/);
  assert.doesNotMatch(prompt, /Include older/);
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
  assert.match(
    result.listings.find((row) => row.url === second.url).content,
    /Date Posted: Dec 24, 2026/,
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

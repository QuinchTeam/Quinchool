import assert from "node:assert/strict";
import test from "node:test";
import {
  discoverBoards,
  searchListings,
  searchPrompt,
} from "./runner-search.mjs";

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
    roles: ["Full Stack Developer"],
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
    /site:linkedin\.com\/jobs\/view\/ Full Stack Developer Philippines/,
  );
  assert.doesNotMatch(prompts[0], /jobstreet|TODAY/);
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

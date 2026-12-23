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

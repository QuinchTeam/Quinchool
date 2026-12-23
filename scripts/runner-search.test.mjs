import assert from "node:assert/strict";
import test from "node:test";
import { searchListings, searchPrompt } from "./runner-search.mjs";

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
  assert.deepEqual(searchListings(events, results), [
    {
      url: "https://ph.jobstreet.com/job/123",
      content: "Title: Junior Developer\nRemote",
    },
  ]);
  assert.deepEqual(searchListings(events, { listings: [] }), []);
});

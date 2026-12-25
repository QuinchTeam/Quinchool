import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { listenForPairing } from "../../runner/runner-connect.mjs";

test("only a matching local callback can redeem a pairing once", async (t) => {
  const web = "https://web.example";
  const approvals = [];
  const server = listenForPairing({
    web,
    port: 0,
    providers: ["codex"],
    paired: () => false,
    connect: (proof) => approvals.push(proof),
  });
  t.after(() => server.close());
  await once(server, "listening");
  assert.equal(server.address().address, "127.0.0.1");
  const local = "http://127.0.0.1:" + server.address().port;
  const state = "1".repeat(32);
  async function navigate(action, nonce = state) {
    const response = await fetch(local + "/" + action + "?state=" + nonce, {
      redirect: "manual",
    });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const url = new URL(response.headers.get("location"));
    assert.equal(url.origin, web);
    assert.equal(url.pathname, "/jobs-scraper/connect");
    return new URLSearchParams(url.hash.slice(1));
  }
  const review = await navigate("connect");
  assert.equal(review.get("result"), "review");
  assert.equal(review.get("providers"), "codex");
  assert.equal(review.has("verifier"), false);
  assert.equal(
    (await navigate("finish", "2".repeat(32))).get("result"),
    "expired",
  );
  assert.equal(approvals.length, 0);
  assert.equal((await navigate("finish")).get("result"), "connected");
  assert.equal((await navigate("finish")).get("result"), "expired");
  assert.equal(approvals.length, 1);
  assert.equal(
    createHash("sha256").update(approvals[0].verifier).digest("hex"),
    review.get("challenge"),
  );
});

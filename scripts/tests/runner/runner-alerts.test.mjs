import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { browserSnapshot, readAlerts } from "../../runner/runner-alerts.mjs";

const page = "https://ph.jobstreet.com/job/541";
const date = "Tue, 12 May 2026 05:00:00 GMT";
const job = '<h1>Engineer</h1><time itemprop="datePosted">2 hours ago</time>';

function archive({
  url = page,
  original = page,
  capture = date,
  encoding = "quoted-printable",
  content = job.replaceAll("=", "=3D"),
} = {}) {
  return Buffer.from(
    [
      "From: <Saved by Browser>",
      "Snapshot-Content-Location: " + original,
      "Date: " + capture,
      "Content-Type: multipart/related;",
      ' boundary="snap"',
      "",
      "--snap",
      "Content-Type: text/html",
      "Content-Location: " + url,
      "Content-Transfer-Encoding: " + encoding,
      "",
      content,
      "--snap",
      "Content-Type: image/svg+xml",
      "",
      "attachment",
      "--snap--",
    ].join("\r\n"),
  );
}

test("extract the first HTML part and preserve only the board path and offset-aware time", () => {
  for (const sample of [
    archive({ url: page + "?tracking=private" }),
    archive({
      encoding: "base64",
      content: Buffer.from(job).toString("base64"),
    }),
  ]) {
    assert.deepEqual(browserSnapshot(sample), {
      pageUrl: page,
      capturedAt: "2026-05-12T05:00:00.000Z",
      html: job,
    });
  }
});

test("omit attachments, active content and styling without deleting job metadata", () => {
  const data =
    '<script type="application/ld+json">{"@type":"JobPosting"}</script>';
  const snapshot = browserSnapshot(
    archive({
      encoding: "8bit",
      content:
        job +
        '<style>private</style><script>private</script><input value="private">' +
        data,
    }),
  );
  assert.equal(snapshot.html, job + data);
  assert.doesNotMatch(JSON.stringify(snapshot), /attachment|private/);
});

test("invalid capture and mismatched page headers cannot supply a snapshot", () => {
  for (const input of [
    {
      url: "https://sg.jobstreet.com/job/541",
      original: "https://sg.jobstreet.com/job/541",
    },
    { url: "https://jobstreet.com.example.org/job/541" },
    { url: "https://bad@ph.jobstreet.com/job/541" },
    { url: "https://ph.jobstreet.com/job/123" },
    { capture: "Tue, 12 May 2026 05:00:00" },
    { capture: "Sat, 01 Jan 2101 11:00:00 GMT" },
    { capture: "broken GMT" },
    { encoding: "unsupported" },
    { content: "x".repeat(180001) },
  ])
    assert.equal(browserSnapshot(archive(input)), undefined);
  assert.equal(browserSnapshot(archive().subarray(0, 200)), undefined);
});

test("job IDs survive snapshot cleanup without unrelated tracking data", () => {
  const snapshot = browserSnapshot(
    archive({
      encoding: "8bit",
      content:
        '<article data-job-id="541" data-tracking="private">' +
        '<h1 data-jobid="541">Developer</h1></article>',
    }),
  );
  assert.equal(
    snapshot.html,
    '<article data-job-id="541"><h1 data-jobid="541">Developer</h1></article>',
  );
});

test("large snapshots keep the job markup when layout attributes can be removed", () => {
  const snapshot = browserSnapshot(
    archive({
      encoding: "8bit",
      content:
        '<article data-job-id="541"><h1 class="' +
        "abc ".repeat(46_000) +
        '">Developer</h1><span data-automation="jobListingDate">3h ago</span></article>',
    }),
  );
  assert.equal(
    snapshot.html,
    '<article data-job-id="541"><h1>Developer</h1><span data-automation="jobListingDate">3h ago</span></article>',
  );
});

test("read local exports without using modification time as the source date", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "job-alerts-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, "job-alerts");
  await mkdir(folder);
  const write = (file, data) => writeFile(join(folder, file), data);
  await write("page.mht", archive());
  await write("broken.mhtml", "broken");
  await write("old.html", job);
  await utimes(join(folder, "old.html"), new Date(0), new Date(0));
  await write("plain.htm", job);
  await write("big.html", "x".repeat(180001));
  await write(
    "browser.html",
    "<!doctype html><html><!--\n Page saved with SingleFile\n url: " +
      page +
      "?x=1\n saved date: Tue May 12 2026 13:00:00 GMT+0800 (Philippine Standard Time)\n-->" +
      job,
  );
  await symlink(join(folder, "plain.htm"), join(folder, "link.html"));
  const { alertHtml, alertStats } = await readAlerts(root, "sample");
  assert.equal(alertHtml.length, 3);
  assert.ok(alertHtml.includes(job));
  const captures = alertHtml.filter((entry) => typeof entry === "object");
  assert.equal(captures.length, 2);
  assert.ok(
    captures.every((entry) => entry.capturedAt === "2026-05-12T05:00:00.000Z"),
  );
  assert.deepEqual(alertStats, {
    inputCount: 6,
    snapshotCount: 2,
    invalidSnapshotCount: 1,
    staleFileCount: 1,
    overLimitCount: 0,
    oversizeCount: 1,
    failedCount: 0,
  });
});

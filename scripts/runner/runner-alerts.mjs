import { constants } from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import { join } from "node:path";

const htmlLimit = 180_000;
const archivePrefixLimit = 2_000_000;

function jobPage(raw) {
  if (!raw || !URL.canParse(raw)) return;
  const url = new URL(raw);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    (url.hostname !== "ph.jobstreet.com" &&
      !/(?:^|\.)(?:linkedin\.com|onlinejobs\.ph)$/.test(url.hostname))
  )
    return;
  const page = url.origin + url.pathname;
  if (page.length <= 2048) return page;
}

function compactSnapshot(html, pageUrl, captured, stats) {
  if (!pageUrl || !Number.isFinite(captured) || captured > Date.now()) return;
  let body = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(
      /<(style|script|svg|picture|iframe|textarea)\b([^<>]*)>[\s\S]*?(?:<\/\1\s*>|$)/gi,
      (block, name, attributes) =>
        name.toLowerCase() === "script" &&
        /\btype\s*=\s*["']?application\/ld\+json\b/i.test(attributes)
          ? block
          : "",
    )
    .replace(
      /<(?:input|img|source|link(?!\b[^<>]*\bcanonical\b)|meta(?!\b[^<>]*(?:itemprop|og:url|published_time|datePosted|dateCreated|dateModified)))\b[^<>]*>/gi,
      "",
    )
    .replace(/<[a-z][^<>]*>/gi, (tag) =>
      tag.replace(
        /\s(?:style|nonce|src|srcset|on[a-z]+|data-(?!(?:automation|testid|jobid|job-id)\s*=)[\w-]+)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>]+)/gi,
        "",
      ),
    )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n/g, "\n")
    .trim();
  if (Buffer.byteLength(body) > htmlLimit) {
    body = body.replace(/<[a-z][^<>]*>/gi, (tag) =>
      tag.replace(
        /\s(?:class|id|tabindex|dir|role|lang|aria-hidden|target)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>]+)/gi,
        (attribute) =>
          /(?:job|card|desc|location|posted|badge|similar|related|markup)/i.test(
            attribute,
          )
            ? attribute
            : "",
      ),
    );
  }
  if (Buffer.byteLength(body) > htmlLimit) {
    if (stats) stats.oversizeCount++;
    return;
  }
  if (body)
    return {
      html: body,
      pageUrl,
      capturedAt: new Date(captured).toISOString(),
    };
}

function singleFileSnapshot(header, bytes, stats) {
  const page = header.match(/^\s*url:[ \t]*(\S+)[ \t]*$/im)?.[1];
  const saved = header.match(/^\s*saved date:[ \t]*(.+)$/im)?.[1];
  if (!saved || !/\bGMT[+-]\d{4}\b/.test(saved)) return;
  return compactSnapshot(
    bytes.toString("utf8"),
    jobPage(page),
    Date.parse(saved),
    stats,
  );
}

// Chrome's first MIME part is the rendered document. Never forward the archive or its attachments.
export function browserSnapshot(bytes, stats) {
  const input = bytes.toString("latin1").replaceAll("\r\n", "\n");
  const headerEnd = input.indexOf("\n\n");
  if (headerEnd < 0 || headerEnd > 16_384) return;
  const headers = input.slice(0, headerEnd).replace(/\n[ \t]+/g, " ");
  const boundary = headers.match(
    /^Content-Type:\s*multipart\/related;.*?\bboundary="?([^"\s;]+)"?/im,
  )?.[1];
  const date = headers.match(/^Date:[ \t]*(.+)$/im)?.[1];
  if (
    !boundary ||
    boundary.length > 128 ||
    !date ||
    !/(GMT|UTC|[+-]\d{4})$/i.test(date)
  )
    return;
  const captured = Date.parse(date);
  if (!Number.isFinite(captured) || captured > Date.now()) return;
  const marker = "\n--" + boundary;
  const start = input.indexOf(marker + "\n", headerEnd);
  if (start < 0) return;
  const part = start + marker.length + 1;
  const content = input.indexOf("\n\n", part);
  if (content < 0 || content - part > 16_384) return;
  const meta = input.slice(part, content).replace(/\n[ \t]+/g, " ");
  if (!/^Content-Type:[ \t]*text\/html(?:;|$)/im.test(meta)) return;
  const pageUrl = jobPage(meta.match(/^Content-Location:[ \t]*(.+)$/im)?.[1]);
  const original = headers.match(
    /^Snapshot-Content-Location:[ \t]*(.+)$/im,
  )?.[1];
  if (!pageUrl || (original && jobPage(original) !== pageUrl)) return;
  const end = input.indexOf(marker, content);
  if (end < 0 || !/^(?:--|\n)/.test(input.slice(end + marker.length))) return;
  const encoded = input.slice(content + 2, end);
  const encoding = meta
    .match(/^Content-Transfer-Encoding:[ \t]*(\S+)/im)?.[1]
    ?.toLowerCase();
  let html;
  if (encoding === "quoted-printable") {
    const decoded = encoded
      .replaceAll("=\n", "")
      .replace(/=([a-f\d]{2})/gi, (_, hex) =>
        String.fromCharCode(parseInt(hex, 16)),
      );
    html = Buffer.from(decoded, "latin1").toString("utf8");
  } else if (encoding === "base64") {
    html = Buffer.from(encoded, "base64").toString("utf8");
  } else if (!encoding || ["7bit", "8bit", "binary"].includes(encoding)) {
    html = Buffer.from(encoded, "latin1").toString("utf8");
  } else return;
  return compactSnapshot(html, pageUrl, captured, stats);
}

// Opt-in exports only. The server never supplies a file name or directory.
export async function readAlerts(directory, scanId) {
  const folder = join(directory, "job-alerts");
  const alertHtml = [];
  const alertStats = {
    inputCount: 0,
    snapshotCount: 0,
    invalidSnapshotCount: 0,
    oversizeCount: 0,
    staleFileCount: 0,
    overLimitCount: 0,
    failedCount: 0,
  };
  let entries = [];
  try {
    const dir = await lstat(folder);
    if (dir.isDirectory())
      entries = await readdir(folder, { withFileTypes: true });
    else alertStats.failedCount++;
  } catch (error) {
    if (error.code !== "ENOENT") alertStats.failedCount++;
  }
  const candidates = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(?:html?|mht(?:ml)?)$/i.test(entry.name))
      continue;
    alertStats.inputCount++;
    const info = await lstat(join(folder, entry.name)).catch(() => null);
    if (!info?.isFile()) alertStats.failedCount++;
    else if (info.mtimeMs < Date.now() - 86400000) alertStats.staleFileCount++;
    else candidates.push({ name: entry.name, modified: info.mtimeMs });
  }
  candidates.sort((a, b) => b.modified - a.modified);
  for (const [index, entry] of candidates.entries()) {
    if (alertHtml.length === 5) {
      alertStats.overLimitCount = candidates.length - index;
      break;
    }
    let file;
    try {
      file = await open(
        join(folder, entry.name),
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      const info = await file.stat();
      const archive = /\.mht(?:ml)?$/i.test(entry.name);
      if (!info.isFile() || info.nlink !== 1 || !info.size) {
        alertStats.failedCount++;
        continue;
      }
      if (info.mtimeMs < Date.now() - 86400000) {
        alertStats.staleFileCount++;
        continue;
      }
      if (!archive && info.size > archivePrefixLimit) {
        alertStats.oversizeCount++;
        continue;
      }
      const buffer = Buffer.alloc(Math.min(info.size, archivePrefixLimit));
      const { bytesRead } = await file.read(buffer);
      if (bytesRead !== buffer.length) {
        alertStats.failedCount++;
        continue;
      }
      const header =
        !archive &&
        buffer
          .toString("utf8", 0, 16_384)
          .match(
            /^\s*(?:<!doctype\b[^>]*>\s*)?(?:<html\b[^>]*>\s*)?<!--\s*Page saved with SingleFile\b[\s\S]*?-->/i,
          )?.[0];
      if (archive || header) {
        const before = alertStats.oversizeCount;
        const snapshot = archive
          ? browserSnapshot(buffer, alertStats)
          : singleFileSnapshot(header, buffer, alertStats);
        if (!snapshot) {
          if (before === alertStats.oversizeCount)
            alertStats.invalidSnapshotCount++;
          continue;
        }
        alertStats.snapshotCount++;
        alertHtml.push(snapshot);
      } else if (info.size > htmlLimit) {
        alertStats.oversizeCount++;
      } else {
        const html = buffer.toString("utf8");
        if (html.trim()) alertHtml.push(html);
        else alertStats.failedCount++;
      }
    } catch {
      alertStats.failedCount++;
    } finally {
      await file?.close().catch(() => {});
    }
  }
  if (alertStats.inputCount || alertStats.failedCount)
    console.log(
      JSON.stringify({
        event: "jobs-scraper.alerts.read",
        scanId,
        ...alertStats,
        acceptedCount: alertHtml.length,
      }),
    );
  return { alertHtml, alertStats };
}

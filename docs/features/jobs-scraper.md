# Jobs scraper

**Scan jobs** checks LinkedIn, JobStreet and OnlineJobs.ph for developer jobs posted today in Manila. The feed includes jobs in the Philippines and remote roles explicitly open to applicants here. At midnight UTC+8 the feed, counts and review list reset. Historical records stay in the database.

**Edit preferences** sets your roles, levels, technologies and work arrangements for scoring. Scans run even when preferences are empty. **List filters** starts clear. Select tags or use **Apply preferences** to narrow the list without rescanning. Any selected tag can match within a group. All active groups must match and exclusions take priority. **Clear filters** restores all saved jobs and leaves scores unchanged.

## One scan

1. Choose agents on one paired computer. Codex starts selected when available. Select Claude or Antigravity to use those subscriptions too. Each CLI uses its own local sign-in and allowance. No search API key is needed.
2. Each board runs independently. The runner searches across software, web, mobile, forward deployed, AI, platform, data, embedded and automation roles at every level with each selected agent. It combines identical board IDs and requests details for up to eight leads per board. Each agent must report a completed search. An empty board gets one broader query. The runner asks subsequent selected agents for unresolved dates. With one agent, a separate date lookup retries missing posting dates. These additional searches consume subscription allowance.
3. FastAPI also reads optional HTML exports. It extracts structured JobPosting data and uses Crawl4AI for dated HTML cards. It normalizes URLs, combines duplicate IDs and considers up to 30 listings per board.
4. Rules check for coding work, extract technologies from listing text and use job or applicant location evidence. A board domain alone cannot establish eligibility. Unconfirmed locations are skipped. LinkedIn posting times, JobStreet listing dates and OnlineJobs.ph publication dates are checked separately from edits. A relative posting age needs an explicit timestamp with time zone from the same snapshot. The entire possible posting interval must fall within today in Manila. Only the date is shown for these estimates. Update dates, crawl dates alone, conflicting days and future timestamps never establish freshness. The API checks dates before saving and when reading jobs and counts.

[LinkedIn](https://www.linkedin.com/legal/user-agreement), [JobStreet](https://ph.jobstreet.com/terms) and [OnlineJobs.ph](https://www.onlinejobs.ph/terms) restrict automated access. The runner searches indexes without directly crawling boards. Coverage depends on indexing and dates publishers expose. Some scans can return no verified postings.

### Optional HTML exports

Place job alerts or listing exports you can share in `~/.quinchool/job-alerts/` on the paired computer. You can sync exports there. Every automatic scan sends up to five regular `.html` or `.htm` files modified in the past 24 hours, up to 180,000 bytes each. Only place files there you intend to send in full to Quinchool. The runner leaves them untouched. Clear all agent checkboxes for an exports-only scan.

The parser reads JobPosting JSON-LD or distinct cards with one direct HTTPS listing link and a publication date such as `<time itemprop="datePosted" datetime="2026-12-24">`. Delivery time and file modification time never establish freshness. No links, remote images or scripts in exports are loaded.

## Match percentage

Tap the percentage on any saved or reviewed job to see how its details match your current preferences. Editing preferences updates the score immediately, including on older jobs. Each configured category carries equal weight.

- A matching role, seniority and location with work mode each earn full credit for their category.
- The stack earns the fraction of preferred technologies confirmed in the saved skills. Two of four earns half credit.
- An excluded level or technology earns zero for that category. Unconfirmed details earn no points. With no preferences the card shows 0% and prompts you to set preferences.

The percentage measures confirmed fit. Scan eligibility also considers the source and posting window. Manual decisions and scan verdicts stay independent of the score.

## Pair a computer

1. Install and sign in to a supported CLI. Install the runner with `pnpm runner:install` on Linux, or start it with `pnpm runner`. Restart after installing a new CLI.
2. Open **Jobs Scraper**, choose **Connect device**, verify the device and account, then approve within five minutes. The runner listens only on `127.0.0.1:43821`. Only the initiating tab can approve it. The local token stays in `~/.quinchool/device.json` with mode 0600.
3. Choose agents on the connected computer. An installed CLI can appear even if its sign-in has expired. Keep the device awake. Use **Cancel scan** to release a lease or **Revoke device** to disconnect.
4. To disable automatic startup, run `systemctl --user disable --now quinchool-runner.service`. Local development can use `QUINCHOOL_API_URL` and `QUINCHOOL_WEB_URL` with a separate home directory.

The runner launches fixed arguments in a temporary directory. Codex runs read-only with the shell disabled. Claude gets WebSearch for discovery. Antigravity uses plan mode and session-scoped deny rules for commands, files, URL access and MCP. No global permission changes are needed.

## Execution and recovery

`POST /jobs-scraper/scans` persists one active scan, preferences and deadline
before returning 202. Automatic search first leases discovery to the selected computer. The API accepts the returned URLs and snippets only for that active lease, then releases it. Only the scan ID enters the queue. A consumer claims the
scan once. Local Nest invokes the same consumer directly. Web polls the authenticated status endpoint every three seconds and reloads the list on completion. A missed refresh keeps the last known progress visible. Closing the browser does not cancel the job.

For hosted scans the consumer reads FastAPI's NDJSON stream. For local
agents the consumer prepares documents on AI and releases the
hosted lease. The selected device polls for work, renews a 90-second lease
every 15 seconds, and submits excerpts by document position. The API sends
the original documents and proposed excerpts to FastAPI for verification.
No AI request stays open while the CLI works. The runner retries temporary heartbeat and submission failures under the same lease. An expired search stops on the next status read so it cannot silently spend subscription allowance again. A disconnected device can reclaim prepared listing extraction before the ten-minute deadline. Partial results
can include per-board errors. A failed CLI login requires signing in locally.

The API checks user, device, scan, deadline and lease before saving. Clearing
the active ID and writing the jobs share one transaction. Expired work can
no longer save. The next state read clears an expired request. Job dates control visibility independently of the time a scan last saw a result.

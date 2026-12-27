# Jobs scraper

**Scan jobs** looks for developer jobs throughout the Philippines. JobStreet searches use only `ph.jobstreet.com`. The Philippine board can establish the country when a listing omits its location. A stated foreign location still takes precedence. OnlineJobs.ph qualifies by source. LinkedIn requires a Philippine location or explicit eligibility for applicants here. Missing cities stay unknown. Preferences change scoring and filters only.

The location matcher uses region and province names adapted from the Philippine Statistics Authority’s [Philippine Standard Geographic Code summary](https://psa.gov.ph/classification/psgc/summary), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The feed uses Philippine time (UTC+8) nationwide. It checks the original posting date first, then a listing creation date if the posting date is unknown. An explicit job update can qualify when neither earlier field is available. A known old posting, old creation date without a posting date, or previously seen ID from another day blocks that fallback. Job cards label **Posted**, **Created**, **Updated** and **First seen** separately. At midnight UTC+8 the feed, counts and review list reset. Historical records stay in the database.

**Edit preferences** sets your roles, levels, technologies and work arrangements for scoring. Scans run even when preferences are empty. **List filters** starts clear. Select tags or use **Apply preferences** to narrow the list without rescanning. Any selected tag can match within a group. All active groups must match and exclusions take priority. **Clear filters** restores all saved jobs and leaves scores unchanged.

## One scan

1. Choose agents on one paired computer. Codex starts selected when available. Select Claude or Antigravity to use those subscriptions too. Each CLI uses its own local sign-in and allowance. No search API key is needed.
2. Each board runs independently. Each selected agent gets six searches covering software, web, mobile, forward deployed, AI, platform, data, embedded and automation roles. If a result card has no link, the agent can search for its distinctive title. Dates and locations must come from the individual result or a card with the same board and job ID.
3. The runner combines results by board and numeric job ID. When no lead has a verifiable posting label, the runner broadens the search once for LinkedIn or for another board with fewer than eight leads. The runner searches the index for more details on up to eight jobs. It then looks for original dates on up to 30 leads per board in batches of eight. These lookups use the selected subscriptions. The runner reserves the final four minutes for submission, page reads and saving.
4. With an agent selected, automatic rule-based scans also check public search cards. A card can add a job even when the agent missed its link. LinkedIn cards can supply a calendar date and a relative age. The reader prioritizes LinkedIn cards dated today for detail reads. OnlineJobs.ph cards can show the original posting time while the detail page shows only the last update. JobStreet cards can supply an exact listing time for the same job ID. Saved exports alone never trigger these requests.
5. FastAPI tries up to 30 individual job pages per board. It checks `robots.txt` for JobStreet and OnlineJobs.ph. It requests LinkedIn's public job search and `/jobs/view/` pages directly without that check, spacing reads at least six seconds apart. A LinkedIn sign-in prompt, verification page or HTTP access denial stops further reads for that board. The scan keeps the cards and details it already read. The reader follows at most one redirect on the same host for the same job ID. It runs without login credentials, script execution or browser cookies. Each response has a 2 MB limit and the whole reading step has up to 210 seconds. FastAPI combines the page's structured data, description and visible labels with matching exports, cards and search results. It preserves conflicting dates and keeps up to 30,000 characters per job.
6. The date check recognizes calendar dates, zone-aware timestamps and Unix timestamps. A clock without a zone on a Philippine listing uses Philippine time. A relative age needs a timestamp from the same page or indexed snapshot. For live HTML, the reader uses the response time adjusted for cache age. It never applies that time to a search snippet. A label like `2h ago` covers a range from two to three hours ago. Both ends must fall on the same Philippine day. A LinkedIn card can show the previous calendar day in UTC. The reader keeps that label and uses the age on the same time element only when the whole range matches that UTC date and falls on a single Philippine day. Conflicting dates, future timestamps, employer profile dates, application deadlines and search recency labels cannot confirm today's posting.
7. The API rechecks the date, previous sightings and applicant location before saving. A later update preserves an already known original posting time.

[LinkedIn](https://www.linkedin.com/legal/user-agreement), [JobStreet](https://ph.jobstreet.com/terms) and [OnlineJobs.ph](https://www.onlinejobs.ph/terms) restrict automated access. Crawl rules, rate limits, JavaScript-only pages or timeouts can prevent a read. **Scan issues** reports those gaps. The scan still checks search results and matching saved pages. A timestamped LinkedIn job page can supply the age displayed between the location and applicant count. An indexed age without the capture time cannot establish the posting day.

### Optional HTML exports

When a search snippet says `3 hours ago` without a capture time, open the job or results page yourself and save the rendered page. Choose **Webpage, Single File** in a browser that supports MHTML, or save a SingleFile HTML export with its original URL and saved date. A results page can supply multiple jobs if each card has one identifiable job link.

Use the folder for your paired runner on that computer.

| Runner            | Folder                           |
| ----------------- | -------------------------------- |
| Local development | `~/.quinchool/local/job-alerts/` |
| Hosted account    | `~/.quinchool/job-alerts/`       |

Automatic scans send HTML from up to five regular files modified in the last 24 hours, newest first. Put only pages you intend to share there. HTML can include private page text. Clear all agent checkboxes to scan saved pages alone. Files stay in place.

- Plain `.html` or `.htm` files can include labeled dates, JobPosting JSON-LD, microdata, accessible labels and embedded JSON for the same board and job ID.
- For `.mhtml` or `.mht`, the runner reads the first HTML part in the first 2 MB and ignores attachments. For SingleFile HTML it reads up to 2 MB. A supported HTTPS board URL and an explicit capture time are required for these snapshots. The runner removes styling and assets and sends at most 180,000 bytes of HTML per file.
- Saved pages never load remote assets or execute scripts. File modification time selects recent files only. It cannot establish a job's posting day.

## Match percentage

Tap the percentage on any saved or reviewed job to see how its details match your current preferences. Editing preferences updates the score immediately, including on older jobs. Each configured category carries equal weight.

- A matching role, seniority and location with work mode each earn full credit for their category.
- The stack earns the fraction of preferred technologies confirmed in the saved skills. Two of four earns half credit.
- An excluded level or technology earns zero for that category. Unconfirmed details earn no points. With no preferences the card shows 0% and prompts you to set preferences.

The percentage measures confirmed fit. Scan eligibility also considers the source and date window. Manual decisions and scan verdicts stay independent of the score.

## Pair a computer

1. Sign in to a supported CLI on the computer that will run searches.
2. For local development, start `pnpm runner:local` from the repository root and open [local Jobs Scraper](http://localhost:3000/jobs-scraper). This uses the local API on port 3001, pairs on `127.0.0.1:43822`, and keeps credentials in `~/.quinchool/local/device.json`. For custom ports use `QUINCHOOL_API_URL` and `QUINCHOOL_WEB_URL` with `pnpm runner`. An API on localhost or 127.0.0.1 selects the same local profile.
3. For a hosted account use `pnpm runner:install` on Linux or `pnpm runner`. This pairs on `127.0.0.1:43821` and uses `~/.quinchool/device.json`. Both runners can run on one computer with independent credentials.
4. Choose **Connect device**, verify the device and account, then approve within five minutes in the same tab. Each device token stays on that computer with mode 0600.
5. Select your agents. An installed CLI can appear even if its sign-in has expired. Keep the device awake. Use **Cancel scan** to release a lease or **Revoke device** to disconnect. To disable automatic startup on Linux, run `systemctl --user disable --now quinchool-runner.service`.

The runner launches fixed arguments in a temporary directory. Codex runs read-only with the shell disabled. Claude gets WebSearch for discovery. Antigravity uses plan mode and session-scoped deny rules for commands, files, URL access and MCP. No global permission changes are needed.

Linux installs a private copy. Run `pnpm runner:install` again to refresh that copy and restart the service after a runner update. See [following a job scan](../architecture/observability.md#following-a-job-scan) for local logs.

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

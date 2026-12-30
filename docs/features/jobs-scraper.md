# Jobs scraper

**Scan jobs** looks for developer jobs throughout the Philippines. A title and an individual job link are enough to save a lead. A missing date, location, description or failed detail read leaves a review note. JobStreet uses only `ph.jobstreet.com` and can establish the country when no location is stated. OnlineJobs.ph qualifies by source. LinkedIn leads without location evidence keep an unknown country. A confirmed foreign-only location on LinkedIn or JobStreet excludes the job.

The location matcher uses region and province names adapted from the Philippine Statistics Authority’s [Philippine Standard Geographic Code summary](https://psa.gov.ph/classification/psgc/summary), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The feed, counts and review list cover today and the preceding six calendar days in Philippine time (UTC+8). Each row shows one date in order of preference, **Posted**, **Updated**, **Created** or **First seen**. A recent update cannot revive a confirmed old posting. For undated leads, the first sighting starts the window. Seeing the same lead again does not reset it. Historical records stay in the database.

Above the saved jobs, select one or two boards or choose **All sources**. Each count reflects the list filters in Settings. **Highest match** puts the strongest matches first. **Latest first** sorts by the date shown on each row. Enable both to sort by match and put newer jobs first within each percentage. These choices save on this device and leave future scans unchanged.

Use the info icon to open a left-side sheet with the full date history, match breakdown, skills, review notes and captured text. The sheet loads the saved description from the owner-scoped `GET /jobs-scraper/jobs/:id` endpoint. The other icons open the source and generate a tailored resume. In **Review scan**, the sheet also lets you change the verdict.

**Settings** has a single match preference, **Preferred** under **Technologies**. Save this list to update scores across your account. Agent selections and list filters save automatically on this device. **Filter by preferred technologies** copies the saved list into the technology filter. A job needs any match within each active filter group. **Clear filters** restores the full list. Filters and preferences never narrow a scan or its detail lookups.

## One scan

1. Choose at least one agent on an online computer in **Settings**. Codex starts selected when available. With no connected selection, the Scan button shows an informational message and a link to Settings. Each agent uses its own local sign-in and allowance.
2. Each board runs independently. Each selected agent gets six searches covering software, web, mobile, forward deployed, AI, platform, data, embedded and automation roles. If a result card has no link, the agent can search for its distinctive title. Dates and locations must come from the individual result or a card with the same board and job ID.
3. The runner combines results by board and numeric job ID. It checks indexed JobStreet results pages for individual `/job/ID` links. The seven-day window applies to each listing, independently of the results page date. A completed JobStreet search with fewer than 30 distinct links gets one more pass covering .NET, SQL, Java, frontend frameworks, backend languages and technical leads. If no agent completes the search and one timed out, the runner tries two short JobStreet queries once, subject to the same deadline. If no lead has a verifiable posting label, LinkedIn gets a second pass and OnlineJobs.ph gets one when it has fewer than eight leads. For up to eight priority jobs per board, the runner asks the selected CLI to read the full public description on the same board and job ID. It strips URL tracking parameters and requests responsibilities, requirements, tools and technologies. If the page is unavailable, the agent can use indexed excerpts. The runner keeps up to 30,000 characters per listing, prioritizing date and location evidence. It then looks for original dates on up to 30 leads per board in batches of eight. These lookups use the selected subscriptions. The runner reserves the final four minutes for submission, page reads and saving.
4. With an agent selected, automatic rule-based scans also check public search cards. A card can add a job even when the agent missed its link. LinkedIn cards can supply a calendar date and a relative age. The reader prioritizes LinkedIn and JobStreet cards with verified dates inside the week for detail reads. OnlineJobs.ph cards can show the original posting time while the detail page shows only the last update. JobStreet cards can supply an exact listing time for the same job ID.
5. FastAPI tries up to 30 individual job pages per board. It checks `robots.txt` for JobStreet and OnlineJobs.ph. It requests LinkedIn's public job search and `/jobs/view/` pages directly without that check, spacing reads at least six seconds apart. An HTTP access denial stops further reads for that board. LinkedIn and JobStreet sign-in or verification pages also stop reads. The scan keeps the cards and details it already read. The reader follows at most one redirect on the same host for the same job ID. It runs without login credentials, script execution or browser cookies. Each response has a 2 MB limit and the whole reading step has up to 210 seconds. FastAPI combines the page's structured data, description and visible labels with matching exports, cards and search results. It preserves conflicting dates and keeps up to 30,000 characters per job.
6. The date check recognizes calendar dates, zone-aware timestamps and Unix timestamps. A clock without a zone on a Philippine listing uses Philippine time. A relative age needs a timestamp from the same page or indexed snapshot. For live HTML, the reader uses the response time adjusted for cache age. It never applies that time to a search snippet. A label like `2h ago` covers a range from two to three hours ago. Both ends must fall on the same Philippine day. A LinkedIn card can show the previous calendar day in UTC. The reader keeps that label and uses the age on the same time element only when the whole range matches that UTC date and falls on a single Philippine day. Conflicting dates, future timestamps, employer profile dates, application deadlines and search recency labels cannot confirm today's posting.
7. With spare page slots, the reader retries up to six saved links without a posting date after fresh results. A three-board automatic scan reserves 30 leads per board and fills unused slots from the remaining cards, up to 90 leads in total. This adds no extra detail requests.
8. The API checks the source, title, date and applicant location. It merges matching board IDs for the same account, preserving the first sighting, stronger evidence and manual verdicts. If a later verified posting date falls outside the week, the job leaves the feed. Unverified age labels and captured excerpts remain available for review. A failed retry alone cannot create a new sighting.

[LinkedIn](https://www.linkedin.com/legal/user-agreement), [JobStreet](https://ph.jobstreet.com/terms) and [OnlineJobs.ph](https://www.onlinejobs.ph/terms) restrict automated access. Crawl rules, rate limits, JavaScript-only pages or timeouts can prevent a read. **Scan notes** reports those gaps. The scan still checks search results and matching saved pages. A timestamped LinkedIn job page can supply the age displayed between the location and applicant count. An indexed age without the capture time cannot establish the posting day.

### Optional HTML exports

When a search snippet says `3 hours ago` without a capture time, open the job or results page yourself and save the rendered page. Choose **Webpage, Single File** in a browser that supports MHTML, or save a SingleFile HTML export with its original URL and saved date. A results page can supply multiple jobs if each card has one identifiable job link.

Use the folder for your paired runner on that computer.

| Runner            | Folder                           |
| ----------------- | -------------------------------- |
| Local development | `~/.quinchool/local/job-alerts/` |
| Hosted account    | `~/.quinchool/job-alerts/`       |

Automatic scans send HTML from up to five regular files modified in the last 24 hours, newest first. Put only pages you intend to share there. HTML can include private page text. Select at least one connected agent to start an automatic scan. Files stay in place.

- Plain `.html` or `.htm` files can include labeled dates, JobPosting JSON-LD, microdata, accessible labels and embedded JSON for the same board and job ID.
- For `.mhtml` or `.mht`, the runner reads the first HTML part in the first 2 MB and ignores attachments. For SingleFile HTML it reads up to 2 MB. A supported HTTPS board URL and an explicit capture time are required for these snapshots. The runner removes styling and assets and sends at most 180,000 bytes of HTML per file.
- Saved pages never load remote assets or execute scripts. File modification time selects recent files only. It cannot establish a job's posting day.

## Match percentage

The API calculates the percentage when it returns jobs. Each distinct technology detected on a job counts once. Divide the number on your preferred list by the number on the job and round to the nearest whole percent. With no detected technologies or no preferences the score is 0%. A technology outside your list earns no credit. Role, seniority, location and work mode have no weight.

For example, if a role lists React, TypeScript and Docker, preferring the first two gives 67%. Open job details and select **+ Docker** to save Docker to your preferences. The job rises to 100% and the other jobs update with it. Remove a preference in Settings. Tap the percentage in the job details to see the counts.

FastAPI extracts technology names from the title and captured description independently of preferences. The [technology catalog](../../packages/job-technologies/catalog.json) maps aliases such as K8s and Kubernetes to one technology. Scans also retain custom technology names from labeled lists. Saving preferences reuses the stored tags. Older listings gain newly recognized tags when scanned again.

Only a manual decision in **Review scan** can reject a job. The migration moves earlier automatic rejections to **Potential** and preserves manual verdicts. A low percentage never hides a job. The feed still applies its source, date and applicant location rules.

## Pair a computer

1. Sign in to a supported CLI on the computer that will run searches.
2. For local development, start `pnpm runner:local` from the repository root and open [local Jobs Scraper](http://localhost:3000/jobs-scraper). This uses the local API on port 3001, pairs on `127.0.0.1:43822`, and keeps credentials in `~/.quinchool/local/device.json`. For custom ports use `QUINCHOOL_API_URL` and `QUINCHOOL_WEB_URL` with `pnpm runner`. An API on localhost or 127.0.0.1 selects the same local profile.
3. For a hosted account use `pnpm runner:install` on Linux or `pnpm runner`. This pairs on `127.0.0.1:43821` and uses `~/.quinchool/device.json`. Both runners can run on one computer with independent credentials.
4. Choose **Settings** and **Connect device**, verify the device and account, then approve within five minutes in the same tab. Each device token stays on that computer with mode 0600.
5. Select your agents. An installed CLI can appear even if its sign-in has expired. Keep the device awake. Use **Cancel scan** to release a lease or **Revoke device** to disconnect. To disable automatic startup on Linux, run `systemctl --user disable --now quinchool-runner.service`.

The runner launches fixed arguments in a temporary directory. Codex runs read-only with the shell disabled. Discovery and date searches use search tools only. During a targeted detail lookup, the runner also allows [Claude WebFetch](https://code.claude.com/docs/en/permissions) or [Antigravity read_url](https://antigravity.google/docs/permissions/?tab=cli) for the selected board host. Antigravity uses plan mode and denies commands, files, downloads, URL execution and MCP. No global permission changes are needed.

Linux installs a private copy. Run `pnpm runner:install` again to refresh that copy and restart the service after a runner update. See [following a job scan](../architecture/observability.md#following-a-job-scan) for local logs.

## Execution and recovery

`POST /jobs-scraper/scans` persists one active scan, its boards, options and deadline
before returning 202. Automatic search first leases discovery to the selected computer. The API accepts the returned URLs and listing text only for that active lease, then releases it. Only the scan ID enters the queue. A consumer claims the
scan once. Local Nest invokes the same consumer directly. Web polls the authenticated status endpoint every three seconds and reloads the list on completion. A missed refresh keeps the last known progress visible. Closing the browser does not cancel the job.

For hosted scans the consumer reads FastAPI's NDJSON stream. If a paired
automatic scan is still reading pages after two minutes, FastAPI grades the
available evidence once and sends a checkpoint when it has jobs. Page reads
continue. The API holds that checkpoint in memory and saves the final result
when it arrives. If the stream drops first, the API can save the checkpoint
under the same scan ID and lease. **Scan notes** lists the unfinished boards.
This recovery never repeats an agent search. Cancellation, an expired lease,
an explicit error or an incomplete checkpoint prevents recovery.

For local agents the consumer prepares documents on AI and releases the
hosted lease. The selected device polls for work, renews a 90-second lease
every 15 seconds, and submits excerpts by document position. The API sends
the original documents and proposed excerpts to FastAPI for verification.
No AI request stays open while the CLI works. The runner retries temporary heartbeat and submission failures under the same lease. It retries a completed submission up to six times with exponential backoff, or three times for HTTP 429. A lost lease stops retries. An expired search stops on the next status read so it cannot silently spend subscription allowance again. A disconnected device can reclaim prepared listing extraction before the ten-minute deadline. Partial results
can include per-board errors. A failed CLI login requires signing in locally.

The API checks user, device, scan, deadline and lease before saving. Clearing
the active ID and writing the jobs share one transaction. Expired work can
no longer save. The next state read clears an expired request. Job dates or the original first sighting control visibility.

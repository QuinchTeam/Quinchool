# Jobs scraper

Choose roles, levels, work modes and boards under **Edit criteria**. Select
an extraction mode on **Jobs Scraper**. To grade one listing, supply its
original URL and text you may share. This skips network collection entirely.
Leaving both fields blank searches authorized boards.

To find a listing through a search engine, try one of these queries.

    site:ph.jobstreet.com/job/ "Full Stack Engineer"
    site:www.linkedin.com/jobs/view/ "Full Stack Engineer" "Philippines"
    site:www.onlinejobs.ph/jobseekers/job/ "Full Stack Engineer"

Search snippets can omit requirements or show expired jobs. Check the
original listing and supply the URL and text you can share. Quinchool
doesn't fetch the pasted URL.

| Mode        | Execution                                                                                                      | External model access            |
| ----------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Rules only  | FastAPI reads structured data, labels and keywords                                                             | None                             |
| Workers AI  | FastAPI asks for quoted facts in [JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) | Workers AI inference credentials |
| Local agent | A paired computer runs an official CLI, which may ask for the full supplied text after the initial excerpt     | Local CLI login                  |

The fallback checkbox enables rules for unresolved extractions only. There
is no automatic upgrade to a paid service. All modes keep the original URL,
deduplicate by board and job ID, use Manila dates, preserve manual decisions
and report missing evidence for review. The model cannot set the source,
job ID or verdict. A CLI subscription still has its own usage limits.

## Source access

`AUTHORIZED_JOB_SOURCES` in AI defaults to empty. Include only boards where
the operator has permission to automate access. Exact names are `LinkedIn`,
`JobStreet` and `OnlineJobs.ph`. The selected subset is applied
before any requests. Access restrictions are reported without escalation.

For production, set Terraform's `authorized_job_sources` to the approved
board names and apply the production configuration. Run the **Deploy**
workflow on `main` with **AI only** selected. GitHub Actions passes the list
to Modal as `AUTHORIZED_JOB_SOURCES`. An empty set disables direct searches
on the next AI deploy. Keep the list separate from the provider secret.
In **Edit criteria**, choose the boards to search. Leave the listing fields
blank and click **Scan jobs** to start collection. This runs on demand.

Review the terms for [LinkedIn Jobs](https://www.linkedin.com/help/linkedin/answer/a1341387/prohibited-software-and-extensions),
[JobStreet Philippines](https://ph.jobstreet.com/terms) and
[OnlineJobs.ph](https://www.onlinejobs.ph/terms). Permission to share
text and permission to fetch pages are separate. Feed posts, Reddit and other
sites are outside this release.

## Pair a computer

1. Install and sign in to an official CLI on the computer that should receive
   the work. Use a personal account whose terms allow this workflow. The
   runner discovers `codex`, `claude` and `agy` on PATH at startup.
2. On Linux with systemd, run `pnpm runner:install` once from the repo
   root. The user service starts now and at login. Rerun the installer to
   update it after changing Node versions or runner code. Other systems
   can run `pnpm runner` in the foreground.
3. In **Jobs Scraper**, select **Local agent** and **Connect device** on
   that computer. Check the account, computer name and CLI list in the new
   tab and select **Approve connection** within five minutes.
4. Return to the original tab. Select the online computer and provider
   after the next refresh (up to ten seconds), then choose **Scan jobs**.
   The provider uses its own local sign-in. Pairing grants no board access.
5. **Cancel scan** ends the active lease. **Revoke device** disconnects the
   device and cancels its active scan. The runner removes the credential
   on the next rejected poll. To stop automatic startup on Linux, run
   `systemctl --user disable --now quinchool-runner.service`.

The runner accepts browser navigation only on `127.0.0.1:43821`. A
connection refusal there means the local service is unavailable. Check
`systemctl --user status quinchool-runner.service`. Only the tab that
started the connection can approve it. The runner keeps the random
verifier in memory and sends it to the API after approval. The browser
sees only a hash. The API stores a hash of the device token and the runner
stores its credential in `~/.quinchool/device.json` with mode `0600`.

The default API is `https://api.quinchool.quinchy.dev`. For foreground
development, set `QUINCHOOL_API_URL=http://localhost:3001` and
`QUINCHOOL_WEB_URL=http://localhost:3000`. Use a separate home directory
for local credentials and stop the installed service before starting a
foreground runner on the same port.

The runner invokes fixed executable arguments in a temporary directory.
Codex runs read-only with shell and search disabled. Claude runs with tools
disabled. Antigravity is offered only when a dedicated profile's
`~/.gemini/antigravity-cli/settings.json` contains every entry below under
[permissions](https://antigravity.google/docs/permissions/?tab=cli).
Use a dedicated OS account if you also use Antigravity interactively.
These rules affect other sessions using that profile.

```json
{
  "permissions": {
    "deny": [
      "command(*)",
      "unsandboxed(*)",
      "read_file(*)",
      "write_file(*)",
      "read_url(*)",
      "execute_url(*)",
      "mcp(*)"
    ]
  }
}
```

## Execution and recovery

`POST /jobs-scraper/scans` persists one active scan, criteria and deadline
before returning 202. Only its ID enters the queue. A consumer claims the
scan once. Local Nest invokes the same consumer directly. Web polls the API
every three seconds. Closing the browser does not cancel the job.

For hosted scans the consumer reads FastAPI's NDJSON stream. For local
agents the consumer prepares permitted documents on AI and releases the
hosted lease. The selected device polls for work, renews a 90-second lease
every 15 seconds, and submits excerpts by document position. The API sends
the original documents and proposed excerpts to FastAPI for verification.
No AI request stays open while the CLI works. A disconnected device may
reclaim an expired lease before the ten-minute scan deadline. Partial results
can include per-board errors. A failed CLI login requires signing in locally.

The API checks user, device, scan, deadline and lease before saving. Clearing
the active ID and writing the jobs share one transaction. Expired work can
no longer save. The next state read clears an expired request. The existing
14-day freshness filter controls which jobs appear in results.

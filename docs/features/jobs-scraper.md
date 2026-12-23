# Jobs scraper

Save roles, levels, work modes and boards in **Edit criteria**. Under **Find jobs** choose how to supply listings. All three inputs work with every extraction mode.

- **Automatic · Codex search** uses the paired computer's [web search](https://developers.openai.com/codex/config-basic/) to find individual jobs. Each selected board runs one discovery session, then a second session looks up up to eight job IDs. This uses your ChatGPT allowance even with rules extraction. Keep the computer awake. A failed detail lookup leaves the original snippet available.
- **Refresh saved details** checks up to eight recent saved search results per selected board, starting with the least recently seen. The paired runner receives only public links and titles alongside the search criteria. The API checks the saved links against your account. Full listings and manual decisions stay protected.
- **Import Google results** opens a search for each selected board when you click its button. Copy the results with links and paste groups into the editable field. For plain text, put each full HTTPS job URL before its title and snippet. Only the text shown in the field goes into the scan. The input limit is 60,000 characters and the parser considers up to 40 results.
- **Paste one listing** grades a URL and the listing text you supply. Use this to replace a short snippet with the full details. Quinchool never fetches the pasted URL.

No dedicated search key or board login is required. LinkedIn, JobStreet and OnlineJobs.ph are search filters. FastAPI accepts only individual listing paths from selected boards. It strips tracking parameters, deduplicates by board and job ID and keeps up to ten jobs per board. Search snippets are potential matches or rejections. Unknown dates and relative times in snippets need verification. A search result cannot replace a stored full listing.

Indexed excerpts can be stale or incomplete. Job IDs must match the same board before combining evidence. The card shows the employment type, technologies and work arrangement when available. Update dates are shown separately and never qualify as posting dates. Missing details remain unconfirmed. Loki records per-board counts for search, enrichment and failures without logging listing text.

## Match percentage

Tap the percentage on any saved or reviewed job to see how its details match your current criteria. Editing criteria updates the score immediately, including on older jobs. Each configured category carries equal weight.

- A matching role, seniority and location with work mode each earn full credit for their category.
- The stack earns the fraction of required technologies confirmed in the saved skills. Two of four earns half credit.
- An excluded level or technology earns zero for that category. Unconfirmed details earn no points. With no criteria set the card shows 0% and prompts you to set criteria.

The percentage measures confirmed fit. Scan eligibility also considers the source and posting window. Manual decisions and scan verdicts stay independent of the score.

## Extraction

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

## Pair a computer

1. Install and sign in to an official CLI on the computer that should receive
   the work. Use a personal account whose terms allow this workflow. The
   runner discovers `codex`, `claude` and `agy` on PATH at startup.
2. On Linux with systemd, run `pnpm runner:install` once from the repo
   root. The user service starts now and at login. Rerun the installer to
   update it after changing Node versions or runner code. Other systems
   can run `pnpm runner` in the foreground.
3. In **Jobs Scraper**, select **Automatic · Codex search** or **Local agent**, then **Connect device** on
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
Codex runs read-only with shell and plugins disabled. It uses search only for discovery. Claude runs with tools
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
before returning 202. Automatic search first leases discovery to the selected computer. The API accepts the returned URLs and snippets only for that active lease, then releases it. Only the scan ID enters the queue. A consumer claims the
scan once. Local Nest invokes the same consumer directly. Web polls the API
every three seconds. Closing the browser does not cancel the job.

For hosted scans the consumer reads FastAPI's NDJSON stream. For local
agents the consumer prepares documents on AI and releases the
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

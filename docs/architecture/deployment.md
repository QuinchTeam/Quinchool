# Deployment and rollback

**Production** runs on Cloudflare Workers and a private Modal server.
Both public domains switched from Cloud Run on December 23, 2026.
GitHub Actions releases `main` after CI passes. To pause automatic releases,
apply Terraform with `enable_deployments = false`. The old Cloud Run services
remain available for rollback. There is no staging environment.

## CI runners

With `USE_BLACKSMITH=true`, each CI run first tries a small Blacksmith job.
If it returns a runner label, all five checks use Blacksmith. If the probe
fails, is blocked by the spending limit, or returns no label, the checks use
GitHub-hosted Ubuntu runners. Each new workflow run tries Blacksmith again.
Production deployment stays on GitHub and requires all five checks to pass.

Install the [GitHub app](https://app.blacksmith.sh) for QuinchTeam/Quinchool.
Set the [GitHub Actions spend limit](https://app.blacksmith.sh/settings/spend-limits)
to $0 and choose **Block new work** before enabling the repository variable.

The probe timeout covers execution, not queue time. If a probe stays queued
or the allowance runs out after a successful probe, set `USE_BLACKSMITH=false`
and rerun the entire workflow. Failed tests never trigger a runner switch.

## Production services

| Component         | Delivery                                                                                                                         | Runtime                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Web               | [vinext and the Cloudflare Vite plugin](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)             | Worker at `quinchool.quinchy.dev`                                               |
| API               | Nest compiled with decorator metadata and [Workers HTTP](https://developers.cloudflare.com/workers/runtime-apis/nodejs/http/)    | Worker at `api.quinchool.quinchy.dev`                                           |
| AI                | One [Modal image](https://modal.com/docs/cli/latest/image) per commit, built from [apps/ai/Dockerfile](../../apps/ai/Dockerfile) | [Authenticated Modal Server](https://modal.com/docs/guide/servers) on port 8080 |
| Scans             | Queue binding `SCANS` and the API consumer                                                                                       | Neon stores criteria, leases and results                                        |
| Uploads           | Worker binding `UPLOADS`                                                                                                         | Existing private R2 bucket `quinchool-uploads`                                  |
| Subscription CLIs | [Paired local runner](../features/jobs-scraper.md)                                                                               | User's computer                                                                 |

Terraform owns infrastructure, the GitHub repository, protection against
deleting main and non-secret Actions variables. Wrangler owns Worker code,
bindings and custom domains. GitHub Actions builds and deploys both Workers,
publishes AI and applies Prisma migrations. Local development keeps Next
and Nest on Node. CI generates the [workerd Prisma client](https://www.prisma.io/docs/orm/reference/prisma-schema-reference)
from the same schema, then compiles the API before Wrangler bundles it.

## Credentials

| Location                                 | Names and scope                                                                                                                                                            |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Actions secrets                          | `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET` for deployment and `CLOUDFLARE_DEPLOY_TOKEN` for Worker releases, routes and bindings                                               |
| Actions secrets copied to the API Worker | `DATABASE_URL` (pooled Neon), the existing `BETTER_AUTH_SECRET`, `MODAL_PROXY_TOKEN` (the combined Modal proxy bearer value)                                               |
| Actions secrets for all servers          | `OTEL_EXPORTER_OTLP_ENDPOINT` and `OTEL_EXPORTER_OTLP_HEADERS` from the [Grafana Cloud OTLP setup](observability.md). Only the public Sentry DSN goes into browser assets. |
| Actions migration step only              | `DIRECT_DATABASE_URL` for the same Neon database                                                                                                                           |
| Modal secret named `quinchool-ai`        | [AI provider keys](../../apps/ai/README.md). Use a separate inference token with no deployment access.                                                                     |
| Terraform environment                    | `CLOUDFLARE_API_TOKEN`, `GITHUB_TOKEN`, and dedicated state credentials `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`. Keep prior Google admin access during transition.    |

Use deployment-specific credentials. Never put provider tokens in browser code,
Terraform variables, queue messages or the repo. Keep the current signing
secret and cookie domain so existing sessions survive. The API uses the
private R2 binding, so it needs no object-storage key in production.

Use a [Modal service user](https://modal.com/docs/guide/service-users) with
Contributor access to the `main` environment. Grant the
[proxy token](https://modal.com/docs/guide/webhook-proxy-auth) access to the
same environment. The deployment checks both anonymous and authenticated
requests against the origin reported by Modal.

For [Cloudflare delivery](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/),
use an account token with Account Settings Read, Workers Scripts Write and
Queues Write. Scope Zone Read and Workers Routes Write to `quinchy.dev`.
DNS changes require separate operator access.
Use a [separate R2 key pair](https://developers.cloudflare.com/r2/api/s3/tokens/)
with Object Read & Write on `quinchool-state` for Terraform. Select its local
AWS credentials profile with `AWS_PROFILE=quinchool-state`.

## Terraform state

The authoritative state is `terraform/production.tfstate` in the private
`quinchool-state` bucket. Use the production root in `infra/terraform` and
set `TF_VAR_ai_service_url` from the Modal Server origin. The GCS snapshot
is a backup. Applying it would omit post-migration changes.

### Completed migration

These steps document the original migration. Routine releases use the
existing R2 state. The migration preserved all 69 resources and their
attributes. Terraform assigned a new lineage in R2 and the initial plan
against the previous configuration reported no changes.

1. Pause Terraform applies. Inventory all resources in the `quinchool`
   project, including those outside Terraform. Record DNS records, service
   revisions, secrets required for rollback and billing ownership. Back up
   the Neon database, necessary logs and existing state securely.
2. In an initialized checkout of the previous revision, save
   `terraform state pull` and `terraform state list` from
   `gs://quinchool-tfstate/terraform`. Verify the backup before proceeding.
   Do not initialize an empty replacement state against live resources.
3. Use Terraform 1.10+ and the separate [bootstrap root](../../infra/terraform/bootstrap)
   to create the private `quinchool-state` bucket. Import it first if it
   already exists. Secure and back up this root's separate local state.
   Give the backend credentials access only to this bucket. Keep state
   outside the uploads bucket.
4. In the initialized production directory, change only the backend and
   Terraform minimum to those in [main.tf](../../infra/terraform/main.tf).
   Keep the earlier resource definitions. Run [`terraform init -migrate-state`](https://developer.hashicorp.com/terraform/cli/commands/init).
   Confirm the destination `terraform/production.tfstate`, inventory, lineage,
   [R2 locking](https://developers.cloudflare.com/terraform/versioning-with-git/store-state-remotely/)
   and a no-change plan before introducing the other changes.
5. Apply the remaining configuration only after the private server origin
   is known. Initialize both roots, regenerate and review provider lock files,
   and set `TF_VAR_ai_service_url` to the returned HTTPS origin without a
   trailing slash. Keep `enable_deployments = false` initially.
   Review the import of the existing uploads bucket, the new queue and
   GitHub variable changes. Stop if a plan would replace data or remove
   live Google resources. Keep a record of the previous workflow variables
   for rollback. Use saved reviewed plans for applies.

## Release

1. Configure the Modal secret and delivery credentials. Run **CD** on
   main with **ai_only** selected for initial provisioning. The server
   starts with zero warm containers, one maximum container, and 3072 MiB
   requested memory. Record its origin in Terraform. Confirm unauthenticated
   calls fail and the proxy token works. The API retries only readiness
   probes on cold-start 503s for up to 60 seconds within the 300-second request
   deadline. It sends the operation once after the service is ready.
   Set the [Modal exit grace period](https://modal.com/docs/guide/servers#container-lifecycle)
   to 300 seconds so active scans can finish during scale-down. The workflow
   verifies the value with `modal server info` before publishing the Workers.
2. Verify the CI bundles and measure both Workers against [free limits](https://developers.cloudflare.com/workers/platform/limits/).
   Check compressed size, CPU for Better Auth and Prisma, and queue usage.
   Verify Modal [budgets](https://modal.com/docs/guide/budgets), cold starts,
   browser memory, model quotas and monthly cost. Scale-to-zero and credits
   alone do not guarantee zero charges. Leave delivery disabled if the
   workload exceeds the budget.
   Use saved examples from all four boards to compare role matching, date
   windows, missing fields and rejected jobs across strategies. Include
   malformed output, revoked devices, quota failures and missing sources.
   Compare latency, peak memory and verified matches with the earlier system.
3. Verify the Web proxy redirects, CORS, shared sessions, sign-in, auth
   callbacks, Neon transactions, avatar reads and writes, chat, résumé
   generation and all three scan modes before ending rollback coverage.
   Include cancellation, duplicate delivery, device expiry and a scan with
   the browser closed. Review [telemetry](observability.md).
4. Drain old scans, record the existing DNS targets and prepare the domain
   transition. Cloudflare [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
   require removing conflicting CNAMEs first. Save the old records, confirm
   the Worker is uploaded, then attach one hostname at a time. Wait for TLS
   and a successful response from Cloudflare before switching the next host.
   Set `enable_deployments = true` through Terraform only when ready. Run
   **CD** with **ai_only** cleared. The workflow builds both bundles,
   deploys AI, checks readiness, runs `prisma migrate deploy`, then publishes
   API followed by Web. Each origin must return a Cloudflare response before
   the workflow proceeds. Later pushes to main release only after CI passes.
5. Verify TLS, sessions, uploads and complete scans on the original domains.
   Confirm a subsequent deployment uses no Google credentials and old
   services no longer receive traffic.

## Rollback and retirement

If a release fails, pause delivery, stop new scans, drain the consumer and
invalidate outstanding leases before restoring previous routes and revisions.
Keep the additive database columns. For a later Worker-only regression,
restore the compatible Worker versions and redeploy the matching Modal
image by SHA. The previous application Dockerfiles and release workflow
remain available in Git history.

After the rollback window, review a **separate** resource-specific retirement
plan. Keep the Google provider and [legacy definitions](../../infra/terraform/gcp.tf)
until their resources are accounted for. Never destroy the shared state.

1. Review deletion protection on domain mappings, secret names and the
   old versioned state bucket individually. Remove old domain mappings,
   invoker grants, then `quinchool-web`, `quinchool-api`, `quinchool-ai`
   and `quinchool-crawl4ai`. Preserve the public Cloudflare routes.
2. Retire the `quinchool` and `dockerhub` artifact repositories, old
   secret versions and names, and the GCS object versions and bucket only
   after restoring a verified R2 backup is possible.
3. Revoke Workload Identity Federation and deployment and runtime grants,
   then service accounts. Inspect APIs, sinks and billing separately.
   Existing API resources use `disable_on_destroy = false`.
4. When the state contains no Google resources, remove the legacy file,
   provider, Google-only locals and lock entry. Verify a clean plan for
   GitHub, the queue and R2. Confirm the project is dedicated to Quinchool
   before any [project shutdown](https://docs.cloud.google.com/resource-manager/docs/delete-restore-projects).
   Retire only this project's billing link and check the next statement.
   Keep shared accounts and unrelated projects intact.

variable "authorized_job_sources" {
  description = "Boards that have granted automated access to the production scraper."
  type        = set(string)
  default     = []

  validation {
    condition     = length(setsubtract(var.authorized_job_sources, ["LinkedIn", "JobStreet", "OnlineJobs.ph", "Indeed"])) == 0
    error_message = "Use exact board names: LinkedIn, JobStreet, OnlineJobs.ph or Indeed."
  }
}

# Repository variables read by .github/workflows/deploy.yml. Nothing here is secret.
locals {
  github_variables = {
    CLOUDFLARE_ACCOUNT_ID = var.cloudflare_account_id
    ENABLE_DEPLOYMENTS    = tostring(var.enable_deployments)
    AI_SERVICE_URL        = var.ai_service_url
    WEB_URL               = "https://${local.web_domain}"
    API_URL               = "https://${local.api_domain}"
    COOKIE_DOMAIN         = ".${local.web_domain}"
    # Sentry DSNs are public; the client one ships to every browser.
    SENTRY_DSN             = "https://11948d72a55bc4b9e9e7ba45537d9b45@o4509361321082880.ingest.us.sentry.io/4509361326063616"
    NEXT_PUBLIC_SENTRY_DSN = "https://11948d72a55bc4b9e9e7ba45537d9b45@o4509361321082880.ingest.us.sentry.io/4509361326063616"
  }
}

resource "github_repository" "quinchool" {
  name         = local.github_repo
  description  = "All-in-one Toolkit"
  homepage_url = "https://quinchool.quinchy.dev/"
  visibility   = "public"
  topics       = ["cloudflare-workers", "fastapi", "modal", "neondb", "nestjs", "nextjs", "prisma"]

  has_issues      = true
  has_projects    = true
  has_wiki        = false
  has_discussions = false

  allow_merge_commit          = true
  allow_squash_merge          = true
  allow_rebase_merge          = true
  allow_auto_merge            = false
  allow_update_branch         = false
  delete_branch_on_merge      = false
  squash_merge_commit_title   = "COMMIT_OR_PR_TITLE"
  squash_merge_commit_message = "COMMIT_MESSAGES"

  archive_on_destroy = true

  lifecycle {
    prevent_destroy = true
  }
}

# Direct pushes to main stay allowed; main just can't be deleted.
resource "github_repository_ruleset" "protect_main" {
  name        = "Protect main"
  repository  = github_repository.quinchool.name
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["~DEFAULT_BRANCH"]
      exclude = []
    }
  }

  rules {
    deletion = true
  }
}

resource "github_actions_variable" "deploy" {
  for_each = merge(local.github_variables, length(var.authorized_job_sources) > 0 ? {
    AUTHORIZED_JOB_SOURCES = join(",", sort(tolist(var.authorized_job_sources)))
  } : {})

  repository    = github_repository.quinchool.name
  variable_name = each.key
  value         = each.value
}

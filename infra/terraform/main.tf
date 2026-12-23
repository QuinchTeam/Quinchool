terraform {
  required_version = ">= 1.10"

  # Migrate the existing state before applying resource changes. See deployment.md.
  backend "s3" {
    bucket                      = "quinchool-state"
    key                         = "terraform/production.tfstate"
    region                      = "auto"
    endpoints                   = { s3 = "https://2b4ccec120d284d624dec0ebfddc9848.r2.cloudflarestorage.com" }
    use_lockfile                = true
    use_path_style              = true
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_metadata_api_check     = true
    skip_s3_checksum            = true
  }

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
    # Retain the provider while the old resources are still in state.
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
    github = {
      source  = "integrations/github"
      version = "~> 6.0"
    }
  }
}

locals {
  project_id   = "quinchool"
  region       = "asia-southeast1"
  github_owner = "QuinchTeam"
  github_repo  = "Quinchool"
  web_domain   = "quinchool.quinchy.dev"
  api_domain   = "api.quinchool.quinchy.dev"
}

provider "google" {
  project = local.project_id
  region  = local.region
}

# Auth: GITHUB_TOKEN env var, e.g. `export GITHUB_TOKEN=$(gh auth token)`.
provider "github" {
  owner = local.github_owner
}

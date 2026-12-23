variable "cloudflare_account_id" {
  type    = string
  default = "2b4ccec120d284d624dec0ebfddc9848"
}

variable "ai_service_url" {
  type        = string
  description = "Authenticated Modal Server origin without a trailing slash."
  validation {
    condition     = can(regex("^https://[a-zA-Z0-9.-]+$", var.ai_service_url))
    error_message = "Use the HTTPS origin returned by the Modal Server deployment."
  }
}

variable "enable_deployments" {
  type        = bool
  default     = true
  description = "Release main after CI passes. Set false to pause production releases."
}

provider "cloudflare" {}

resource "cloudflare_queue" "scans" {
  account_id = var.cloudflare_account_id
  queue_name = "quinchool-scans"
}

# Adopt the existing private bucket without copying or exposing any avatars.
import {
  to = cloudflare_r2_bucket.uploads
  id = "${var.cloudflare_account_id}/quinchool-uploads/default"
}

resource "cloudflare_r2_bucket" "uploads" {
  account_id = var.cloudflare_account_id
  name       = "quinchool-uploads"

  lifecycle {
    prevent_destroy = true
  }
}

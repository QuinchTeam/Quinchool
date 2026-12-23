# Separate, local bootstrap state. Never place it in the bucket it creates.
terraform {
  required_version = ">= 1.10"
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }
}

provider "cloudflare" {}

resource "cloudflare_r2_bucket" "state" {
  account_id = "2b4ccec120d284d624dec0ebfddc9848"
  name       = "quinchool-state"

  lifecycle {
    prevent_destroy = true
  }
}

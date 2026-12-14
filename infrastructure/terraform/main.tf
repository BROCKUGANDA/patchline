# PATCHLINE infrastructure (T-027) — provider-agnostic baseline.
# Default: local state + no-op resources (safe to `terraform init` anywhere).
# Uncomment the cloud block + managed resources for your provider.
terraform {
  required_version = ">= 1.5"
  required_providers {
    # cloud = { source = "hashicorp/aws", version = "~> 5.0" }  # or azurerm/google
  }
}

variable "environment" {
  type    = string
  default = "staging"
}

variable "image_tag" {
  type    = string
  default = "latest"
}

locals {
  name = "patchline-${var.environment}"
  tags = {
    Application = "patchline"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# --- Managed PostgreSQL (real droplets/engines per provider) -----------------
# module "database" {
#   source  = "terraform-aws-modules/rds/aws"
#   engine  = "postgres"
#   engine_version = "16"
#   instance_class = "db.t4g.micro"
#   allocated_storage = 20
#   multi_az = false  # set true for HA (T-039) in production
#   tags = local.tags
# }

# --- Container registry (T-031) ----------------------------------------------
# resource "aws_ecr_repository" "api" {
#   name = "patchline-api"
#   image_tag_mutability = "IMMUTABLE"
#   image_scanning_configuration { scan_on_push = true }
# }

# --- Object storage for evidence uploads (T-046) ----------------------------
# resource "aws_s3_bucket" "evidence" {
#   bucket = "${local.name}-evidence"
# }

output "environment" { value = local.name }
output "image_tag" { value = var.image_tag }
output "tags" { value = local.tags }

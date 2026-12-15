# Terraform Configuration for TrackWISE S3 Infrastructure
# Automates creation of S3 bucket with security best practices

terraform {
  required_version = ">= 1.0"
  
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

# Variables
variable "bucket_name" {
  description = "S3 bucket name for file uploads"
  type        = string
  default     = "trackwise-uploads" # S3 bucket names must be globally unique and lowercase
}

variable "allowed_origins" {
  description = "Frontend origins allowed to upload directly from the browser"
  type        = list(string)
  default     = ["https://app.example.com"]
}

variable "aws_region" {
  description = "AWS region"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Environment (dev/staging/production)"
  type        = string
  default     = "production"
}

# Provider configuration
provider "aws" {
  region = var.aws_region
}

# S3 Bucket
resource "aws_s3_bucket" "uploads" {
  bucket = var.bucket_name

  tags = {
    Name        = "TrackWISE Uploads"
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

# Block Public Access (ALL 4 SETTINGS)
resource "aws_s3_bucket_public_access_block" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Versioning (Data Protection)
resource "aws_s3_bucket_versioning" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  versioning_configuration {
    status = "Enabled"
  }
}

# Server-Side Encryption (AES256)
resource "aws_s3_bucket_server_side_encryption_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
    bucket_key_enabled = true
  }
}

# Lifecycle Policy (Cost Optimization)
resource "aws_s3_bucket_lifecycle_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  rule {
    id     = "delete-old-files"
    status = "Enabled"

    expiration {
      days = 90
    }

    noncurrent_version_expiration {
      noncurrent_days = 30
    }
  }
}

# CORS Configuration (for direct browser uploads - optional)
resource "aws_s3_bucket_cors_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["GET", "PUT", "POST", "DELETE"]
    allowed_origins = var.allowed_origins
    expose_headers  = ["ETag"]
    max_age_seconds = 3000
  }
}

# IAM Policy Document
data "aws_iam_policy_document" "s3_access" {
  statement {
    sid    = "AllowListBucket"
    effect = "Allow"

    actions = [
      "s3:ListBucket",
      "s3:GetBucketLocation",
    ]

    resources = [
      aws_s3_bucket.uploads.arn,
    ]
  }

  statement {
    sid    = "AllowObjectOperations"
    effect = "Allow"

    actions = [
      "s3:GetObject",
      "s3:PutObject",
      "s3:DeleteObject",
    ]

    resources = [
      "${aws_s3_bucket.uploads.arn}/*",
    ]

    condition {
      test     = "StringEquals"
      variable = "s3:x-amz-server-side-encryption"
      values   = ["AES256"]
    }
  }
}

# IAM Policy
resource "aws_iam_policy" "s3_access" {
  name        = "TrackWISES3Policy"
  description = "Least privilege policy for TrackWISE S3 access"
  policy      = data.aws_iam_policy_document.s3_access.json

  tags = {
    Name        = "TrackWISE S3 Policy"
    Environment = var.environment
  }
}

# IAM User (for application)
resource "aws_iam_user" "app_user" {
  name = "TrackWISE-app"

  tags = {
    Name        = "TrackWISE Application User"
    Environment = var.environment
  }
}

# Attach policy to user
resource "aws_iam_user_policy_attachment" "app_user_s3" {
  user       = aws_iam_user.app_user.name
  policy_arn = aws_iam_policy.s3_access.arn
}

# Generate access key (only use in non-production environments)
resource "aws_iam_access_key" "app_user" {
  user = aws_iam_user.app_user.name
}

# Outputs
output "bucket_name" {
  description = "S3 bucket name"
  value       = aws_s3_bucket.uploads.id
}

output "bucket_arn" {
  description = "S3 bucket ARN"
  value       = aws_s3_bucket.uploads.arn
}

output "bucket_region" {
  description = "S3 bucket region"
  value       = aws_s3_bucket.uploads.region
}

output "iam_policy_arn" {
  description = "IAM policy ARN"
  value       = aws_iam_policy.s3_access.arn
}

output "iam_user_name" {
  description = "IAM user name"
  value       = aws_iam_user.app_user.name
}

output "access_key_id" {
  description = "IAM access key ID (sensitive)"
  value       = aws_iam_access_key.app_user.id
  sensitive   = true
}

output "secret_access_key" {
  description = "IAM secret access key (sensitive)"
  value       = aws_iam_access_key.app_user.secret
  sensitive   = true
}

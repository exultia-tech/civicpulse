# CivicPulse - Google Cloud Platform Terraform Deployment
# Replaces $25k-$75k/yr proprietary GovWeb / Granicus contracts with ~$15-$45/mo GCP serverless infrastructure.

terraform {
  required_version = ">= 1.5.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }
}

variable "project_id" {
  description = "GCP Project ID"
  type        = string
}

variable "region" {
  description = "GCP deployment region"
  type        = string
  default     = "us-central1"
}

variable "service_name" {
  description = "Cloud Run service name"
  type        = string
  default     = "civicpulse"
}

variable "image_uri" {
  description = "Container image URI in Artifact Registry"
  type        = string
}

provider "google" {
  project = var.project_id
  region  = var.region
}

resource "google_storage_bucket" "civic_assets" {
  name                        = "${var.project_id}-${var.service_name}-assets"
  location                    = var.region
  uniform_bucket_level_access = true
  versioning {
    enabled = true
  }
}

resource "google_storage_bucket" "static_backup" {
  name                        = "${var.project_id}-${var.service_name}-static-failover"
  location                    = var.region
  uniform_bucket_level_access = true
  website {
    main_page_suffix = "index.html"
    not_found_page   = "404.html"
  }
}

resource "google_pubsub_topic" "civic_notifications" {
  name = "${var.service_name}-notifications"
}

resource "google_cloud_run_v2_service" "opengovweb" {
  name     = var.service_name
  location = var.region

  template {
    scaling {
      min_instance_count = 0
      max_instance_count = 10
    }
    containers {
      image = var.image_uri
      ports {
        container_port = 8080
      }
      env {
        name  = "GCS_ASSETS_BUCKET"
        value = google_storage_bucket.civic_assets.name
      }
      env {
        name  = "GCP_PUBSUB_TOPIC"
        value = google_pubsub_topic.civic_notifications.id
      }
      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }
    }
  }
}

resource "google_cloud_run_v2_service_iam_member" "public_access" {
  location = google_cloud_run_v2_service.opengovweb.location
  name     = google_cloud_run_v2_service.opengovweb.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

output "service_url" {
  value = google_cloud_run_v2_service.opengovweb.uri
}

output "assets_bucket" {
  value = google_storage_bucket.civic_assets.name
}

output "notifications_topic" {
  value = google_pubsub_topic.civic_notifications.id
}

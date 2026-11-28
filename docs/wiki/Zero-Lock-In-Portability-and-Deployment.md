# Zero-Lock-In Portability, Storage & Deployment

CivicPulse is engineered so an organization **always owns 100% of its data, templates, and documents**—and can plug directly into cloud or productivity storage it already pays for instead of paying SaaS storage markups.

![GCP Cloud Run Blueprint & Microsoft SharePoint Graph Sync Mapper](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/10-admin-portability-sharepoint.png)

---

## 1. Plug Into Existing Storage (Microsoft 365 / SharePoint & Google Cloud)

- **Microsoft SharePoint Online / Microsoft Graph (`deploy/sharepoint/graph-sync.mjs`):**
  Maps CMS Pages → `SitePages`, Meetings → `/Lists/PublicMeetings`, Resources/Documents → `/Shared Documents/Public`, Staff Directory → `/Lists/StaffDirectory`, and Bids/RFPs → `/Lists/BidsRFPs`. Preview live payloads in `/admin` → **GCP & SharePoint Portability** or run `npm run sync:sharepoint`.
- **One-Click Open-Data JSON & CSV Exports:**
  - `GET /api/v1/export/json` exports a portable schema (`civicpulse-portable-archive/v1`) with citizen private contact PII (`reporter_email`, `reporter_phone`, `requester_email`, `citizen_email`) automatically redacted.
  - `GET /api/v1/export/csv/{module}` downloads clean CSVs for `bids`, `jobs`, `meetings`, `staff`, `facilities`, `resources`, `service_requests`, and public `foia_requests`.
- **Static HTML Disaster-Recovery Failover (`npm run export:static`):**
  Generates a standalone, zero-backend static HTML + JSON snapshot ready for Google Cloud Storage, Cloud CDN, Cloudflare Pages, S3, or GitHub Pages.

---

## 2. Deployment Options

### Docker (Non-Root, Self-Seeding)
The included [`Dockerfile`](https://github.com/exultia-tech/civicpulse/blob/main/Dockerfile) runs as unprivileged `USER node`, builds a fresh read-only golden SQLite database at build time, and exposes port `8080`:

```bash
docker build -t civicpulse .
docker run -p 8080:8080 -e DEMO_MODE=1 civicpulse
```

### Google Cloud Run (Scale-to-Zero Serverless)
Deploy via [`cloudbuild.yaml`](https://github.com/exultia-tech/civicpulse/blob/main/cloudbuild.yaml) or Terraform ([`deploy/gcp/main.tf`](https://github.com/exultia-tech/civicpulse/blob/main/deploy/gcp/main.tf)):

```bash
gcloud run deploy civicpulse \
  --source . \
  --region us-central1 \
  --allow-unauthenticated
```

### Fly.io & Render
Ready-to-use manifests are included in [`fly.toml`](https://github.com/exultia-tech/civicpulse/blob/main/fly.toml) and [`render.yaml`](https://github.com/exultia-tech/civicpulse/blob/main/render.yaml). See [`deploy/DEMO-DEPLOY.md`](https://github.com/exultia-tech/civicpulse/blob/main/deploy/DEMO-DEPLOY.md) for step-by-step guides.

---

## 3. Isolated Public Demo Mode & Security Hardening

Setting `DEMO_MODE=1` (or running `npm run start:demo`) enables a hardened evaluation sandbox suitable for public stakeholder/council demos:

- **Ephemeral Hourly-Resetting Database:** Clones the read-only golden database (`CIVICPULSE_GOLDEN_DB`) to an isolated runtime file (`CIVICPULSE_DB`) and resets cleanly every `DEMO_RESET_MINUTES` (default `60`).
- **Search Engine Blocking:** Serves `robots.txt` (`Disallow: /`) and `X-Robots-Tag: noindex, nofollow, noarchive`.
- **Hardened HTTP & Filesystem Boundaries:**
  - Strict CSP (`script-src 'self'`), `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, and automatic `Secure` cookies behind HTTPS proxies (`X-Forwarded-Proto`).
  - Realpath + `path.sep` containment on static and archive routes (blocking path traversal, symlinks, Windows backslash/drive escapes, and directory streams).
  - Sliding-window per-IP rate limiting, Slowloris timeouts (`headersTimeout`, `requestTimeout`), `128 KB` JSON payload caps in demo mode, host-path redaction, URL scheme validation (blocking `javascript:`/`data:`/`file:` and external phishing redirects in alerts/menus), and disabled disk writes / staff account creation.
- **Recommended Self-Hosted Isolation:** When hosting on a Linux VM, run as a dedicated `nologin` user under `systemd` with `ProtectSystem=strict`, `ReadWritePaths=/var/lib/civicpulse`, `NoNewPrivileges=yes`, `PrivateTmp=yes`, and `MemoryMax=512M`.

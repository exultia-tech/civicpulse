# CivicPulse

**An open-source (MIT) CMS, DMS, Resident/Member CRM, and Civic Engagement Platform built to free local governments, HOAs, and nonprofits from expensive, proprietary SaaS lock-in.**

Replaces **GovWeb & Granicus** (`govAccess`, `OpenCities`, `govDelivery`, `govMeetings` / Legistar, `govService` / OpenForms, GovQA) plus **CivicRec / ActiveNet** class & facility registration in a single lightweight codebase. Runs locally in 1 second on **Node.js 22+** with built-in `node:sqlite`, deploys cleanly to **Google Cloud Run**, Fly.io, Render, or self-hosted VMs/Docker, and plugs straight into **Microsoft 365 / SharePoint Online** or **Google Cloud Storage** so agencies always own their data and storage.

---

## Key Capabilities

| Legacy Module Replaced | CivicPulse Equivalent | Status |
| :--- | :--- | :--- |
| **Universal Adaptive Interface** | One codebase that dynamically adapts navigation, copy, and modules across **Municipality (`city`)**, **HOA / Condo (`hoa`)**, and **Nonprofit / Membership (`nonprofit`)** modes | Built-in |
| **Granicus govAccess / OpenCities CMS** | Structured CMS Pages, Accessible Block Inserter, Editorial Workflow (`Draft → In Review → Published → Archived`), Revision History & Rollback, RBAC | Built-in |
| **ADA / WCAG Compliance Add-ons** | Automated Source-Level **WCAG 2.2 Level AA & Section 508 Auditor** (live pre-publish + site-wide scanner) | Built-in |
| **Granicus govMeetings / Legistar / Agendas** | Boards & Commissions, Accessible HTML Agenda Packets, Roll-Call Vote Recording, Approved Minutes, `.ics` Downloads, Online Citizen Public Comment | Built-in |
| **CivicRec / ActiveNet / Eventbrite CRM** | Unified Resident / Household CRM Accounts, Dependent Management, Automatic Resident vs. Non-Resident Pricing, Waitlist Auto-Promotion, Facility Booking Conflict Checks, Targeted CRM Segment Broadcasts | Built-in |
| **Granicus govDelivery / Looped In** | Topic-based Email & SMS Subscriptions, Broadcast Composer, Auto-Triggers on Alerts/News/Agendas/Bids/Jobs, Delivery Outbox | Built-in |
| **Granicus govService / 311** | 311 Citizen Service Request Intake, Auto Department Routing, Public Ticket Tracker (`SR-YYYY-XXXX`), Staff Resolution Queue | Built-in |
| **Granicus GovQA / Public Records** | FOIA / Public Records Portal, Automatic 5-Business-Day Statutory SLA Calculation, Public Reading Room Archive | Built-in |
| **GovWeb Forms / Granicus OpenForms** | Dynamic Form Builder (JSON schema fields), Accessible Citizen Renderer, Reference Receipts (`FRM-YYYY-XXXX`), Submissions Inbox | Built-in |
| **GovWeb Alerts, Bids, Jobs, Facilities, Calendar, News, Directory & Resources** | Complete Database-Backed Civic Web Apps with RSS 2.0, iCalendar (`.ics`), CSV Downloads, and Online Vendor/Applicant Submission | Built-in |
| **Zero-Lock-In Portability & Security** | OpenAPI 3.1 REST API, One-Click PII-Redacted Open-Data JSON Archive, Static HTML Failover Export (GCS/Cloud CDN), Microsoft SharePoint Graph Sync, Hardened Isolated `DEMO_MODE=1` Sandbox | Built-in |

---

## Quick Start (Local Server)

Requires **Node.js 22.13+** (uses built-in `node:sqlite`, zero C++ build tools required).

```bash
npm install
npm start
```

- **Citizen Portal**: `http://127.0.0.1:3080/`
- **Staff Admin CMS Studio**: `http://127.0.0.1:3080/admin`
- **OpenAPI 3.1 Spec**: `http://127.0.0.1:3080/api/v1/openapi.json`
- **RSS / iCalendar Feeds**: `/feeds/news.xml`, `/feeds/alerts.xml`, `/feeds/bids.xml`, `/feeds/calendar.ics`

### Isolated Public Demo Sandbox Mode
Run with an ephemeral hourly-resetting database, per-IP rate limiting, `noindex` headers, and lockdown guards (`DEMO_MODE=1`):

```bash
npm run start:demo
```

See [deploy/DEMO-DEPLOY.md](deploy/DEMO-DEPLOY.md) for Docker, Google Cloud Run, Fly.io, and Render deployment blueprints.

### Sample Seed Accounts ("City of Civic Falls")
**Staff Admin RBAC (`/admin`):**
| Role | Username | Password | Permissions |
| :--- | :--- | :--- | :--- |
| System Admin | `admin` | `CivicAdmin2026!` | Full platform access, Users, Settings, Publishing, Portability |
| Web Editor | `editor` | `WebEditor2026!` | Pages, WCAG Audits, Alerts, News, Menus, Broadcasts |
| City Clerk | `clerk` | `CityClerk2026!` | Public Meetings, Agendas, Roll-Call Votes, Minutes, FOIA Queue |
| Public Works Lead | `publicworks` | `DeptLead2026!` | Drafts (Submit for Review), 311 Service Requests, Bids, Facilities |

**Resident / Member CRM Portal (`/`):**
- Verified Resident Family: `resident@civicfalls.demo` / `CivicResident2026!` (ZIP `54321`)
- Non-Resident Guest: `visitor@oakvalley.demo` / `Neighbor2026!`
- HOA Homeowner: `homeowner@oakridge-hoa.demo` / `Homeowner2026!`

Configure resident verification ZIPs/city via environment variables: `RESIDENT_ZIPS=54321,54322` and `RESIDENT_CITY="Civic Falls"`.

---

## Automated Tests & Portability Scripts

```bash
# Run full End-to-End & security regression test suite
npm test

# Re-seed sample database ("City of Civic Falls")
npm run seed

# Generate 100% static HTML/JSON failover site (ready for GCS / Cloud CDN / GitHub Pages)
npm run export:static

# Preview Microsoft SharePoint Online / Microsoft Graph Sync Plan
npm run sync:sharepoint
```

## Deploying to Google Cloud Platform (GCP)

Use the included [`Dockerfile`](Dockerfile), [`cloudbuild.yaml`](cloudbuild.yaml), and Terraform module ([`deploy/gcp/main.tf`](deploy/gcp/main.tf)):

```bash
gcloud builds submit --config cloudbuild.yaml \
  --project=YOUR_GCP_PROJECT \
  --substitutions=_REGION=us-central1,_SERVICE=civicpulse
```

## License

MIT License — see [LICENSE](LICENSE).

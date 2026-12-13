# CivicPulse

**An open-source (GNU GPLv3) CMS, DMS, Resident/Member CRM, and Civic Engagement Platform built to free local governments, HOAs, and nonprofits from expensive, proprietary SaaS lock-in.**

Consolidates municipal web publishing, agendas & minutes, resident alerts, 311 service requests, public records (FOIA), dynamic online forms, and class/facility registration into a single lightweight codebase. Runs locally in 1 second on **Node.js 22+** with built-in `node:sqlite`, deploys cleanly to **Google Cloud Run**, Fly.io, Render, or self-hosted VMs/Docker, and plugs straight into **Microsoft 365 / SharePoint Online** or **Google Cloud Storage** so agencies always own their data and storage.

> **Research & Proof-of-Concept Disclaimer**
> CivicPulse is published strictly as open-source civic-tech research and a reference architecture using fictional placeholder data for the **City of Civic Falls**. It is **not** turnkey production municipal software and carries **no warranty** under the [GNU General Public License v3.0](LICENSE). Do not deploy it to handle real municipal records, resident PII, or payments without completing the production hardening checklist below.

![CivicPulse Citizen Portal](docs/screenshots/01-citizen-portal-city.png)

---

## Visual Tour & Documentation

Browse the complete guides in **[docs/wiki/](docs/wiki/Home.md)** (and the GitHub Wiki):

- **[Citizen Portal & Universal Adaptive Modes](docs/wiki/Citizen-Portal-and-Adaptive-Modes.md)** — Municipality, HOA/Condo, and Nonprofit modes from one core
- **[Meetings, Agendas & Public Comment](docs/wiki/Meetings-Agendas-and-Public-Comment.md)** — HTML agendas, staff reports, roll-call votes, `.ics` feeds, citizen testimony
- **[Resident CRM & Program Registration](docs/wiki/Resident-CRM-and-Program-Registration.md)** — Household accounts, resident pricing, auto-waitlists, facility bookings, CRM 360° & segment broadcasts
- **[Admin Studio & WCAG 2.2 AA Auditor](docs/wiki/Admin-Studio-and-WCAG-Auditor.md)** — RBAC, editorial workflow, revision rollback, executive TCO savings, source-level WCAG 2.2 AA scanner
- **[Zero-Lock-In Portability & Deployment](docs/wiki/Zero-Lock-In-Portability-and-Deployment.md)** — Microsoft SharePoint / Graph sync, GCP Cloud Run, static failover, and hardened `DEMO_MODE=1`
- **[Legacy Civic SaaS Migration Mapping](docs/MIGRATION-MAPPING.md)** — Reference table mapping proprietary municipal CMS, meetings, alerts, 311, FOIA, accessibility, and recreation modules to CivicPulse equivalents & endpoints

| Universal HOA Mode | Agendas, Staff Reports & Votes |
| :---: | :---: |
| ![HOA Adaptive Mode](docs/screenshots/02-adaptive-mode-hoa.png) | ![Meetings & Agendas](docs/screenshots/04-meetings-agendas.png) |

| Classes, Pricing & Auto-Waitlist | Unified Household CRM Account |
| :---: | :---: |
| ![Classes & Events](docs/screenshots/05-programs-classes-waitlist.png) | ![Resident CRM Account](docs/screenshots/06-member-crm-account.png) |

| Staff Admin Studio & TCO Savings | Automated WCAG 2.2 AA Auditor |
| :---: | :---: |
| ![Admin Dashboard](docs/screenshots/07-admin-dashboard-tco.png) | ![WCAG 2.2 AA Auditor](docs/screenshots/08-admin-wcag-auditor.png) |

| Staff CRM 360° & Segment Broadcasts | GCP & SharePoint Portability Hub |
| :---: | :---: |
| ![CRM 360 & Segment Outreach](docs/screenshots/09-admin-crm-360.png) | ![GCP & SharePoint Sync](docs/screenshots/10-admin-portability-sharepoint.png) |

---

## Key Capabilities

| Capability Area | What CivicPulse Includes | Status |
| :--- | :--- | :--- |
| **Universal Adaptive Interface** | One codebase that dynamically adapts navigation, copy, and modules across **Municipality (`city`)**, **HOA / Condo (`hoa`)**, and **Nonprofit / Membership (`nonprofit`)** modes | Built-in |
| **Civic CMS & Editorial Workflow** | Structured CMS Pages, Accessible Block Inserter, Editorial Workflow (`Draft → In Review → Published → Archived`), Revision History & Rollback, RBAC | Built-in |
| **ADA / WCAG Compliance Engine** | Automated Source-Level **WCAG 2.2 Level AA & Section 508 Auditor** (live pre-publish + site-wide scanner) | Built-in |
| **Agendas, Minutes & Public Meetings** | Boards & Commissions, Accessible HTML Agenda Packets, Roll-Call Vote Recording, Approved Minutes, `.ics` Downloads, Online Citizen Public Comment | Built-in |
| **Unified Resident / Member CRM & Classes** | Household CRM Accounts, Dependent Management, Automatic Resident vs. Non-Resident Pricing, Waitlist Auto-Promotion, Facility Booking Conflict Checks, Targeted CRM Segment Broadcasts | Built-in |
| **Community Alerts & Subscriptions** | Topic-based Email & SMS Subscriptions, Broadcast Composer, Auto-Triggers on Alerts/News/Agendas/Bids/Jobs, Delivery Outbox | Built-in |
| **311 Citizen Service Requests** | 311 Service Request Intake, Auto Department Routing, Public Ticket Tracker (`SR-YYYY-XXXX`), Staff Resolution Queue | Built-in |
| **Public Records & FOIA Portal** | FOIA / Public Records Portal, Automatic 5-Business-Day Statutory SLA Calculation, Public Reading Room Archive | Built-in |
| **Dynamic Online Form Builder** | Dynamic Form Builder (JSON schema fields), Accessible Citizen Renderer, Reference Receipts (`FRM-YYYY-XXXX`), Submissions Inbox | Built-in |
| **Civic Web Apps Suite** | Emergency Alerts, Procurement Bids/RFPs, Jobs, Parks & Facilities, Calendar, News Releases, Staff Directory & Resource Center with RSS 2.0, `.ics`, and CSV | Built-in |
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
Run with an ephemeral resetting database, per-IP rate limiting, `noindex` headers, and lockdown guards (`DEMO_MODE=1`):

```bash
npm run start:demo
```

To schedule a nightly reset of the fictional **City of Civic Falls** sample database instead of an hourly interval, set `DEMO_RESET_SCHEDULE=nightly` and `DEMO_RESET_HOUR_UTC=8` (or set `DEMO_AUTO_RESET=0` and `DEMO_RESET_MINUTES=0` to disable automatic resets).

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

## Production Hardening Checklist (For Forks)

If a municipality or organization forks this reference architecture for real-world deployment, complete these steps before production use:

1. **Managed HA Database:** Replace local SQLite with managed PostgreSQL (e.g., Cloud SQL) with automated encrypted backups, point-in-time recovery, and connection pooling.
2. **Enterprise Identity & SSO:** Replace local demo passwords with OIDC / SAML SSO (e.g., Microsoft Entra ID) and MFA for staff and residents.
3. **Hosted PCI Checkout:** Never collect or store payment card data directly; integrate a third-party hosted checkout redirect/webhook for program fees and facility rentals.
4. **Verified Outbound Messaging:** Connect alerts and broadcasts to authenticated SMTP/SES/SendGrid and an A2P-compliant SMS provider rather than the local outbox stub.
5. **Independent Audits:** Perform third-party penetration testing, load testing, public-records retention review, and an independent WCAG 2.1/2.2 Level AA audit (per DOJ Title II requirements).

## License

Copyright (C) 2026 William Strika / Exultia Technologies, PBC

Licensed under the **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)** — see [LICENSE](LICENSE) and [NOTICE](NOTICE).

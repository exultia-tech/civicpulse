# Welcome to the CivicPulse Wiki

**CivicPulse** is an open-source (MIT) civic CMS, document management system, legislative archive, and unified resident/member CRM built to replace expensive proprietary government SaaS platforms (**GovWeb**, **Granicus** `govAccess`/`govMeetings`/`govDelivery`/`govService`/`GovQA`, and **CivicRec/ActiveNet**) with zero vendor lock-in.

![CivicPulse Citizen Portal Homepage](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/01-citizen-portal-city.png)

---

## Why CivicPulse?

Most local governments, HOAs, and community nonprofits pay tens of thousands of dollars annually for fragmented legacy portals—often still running decade-old templates that block search indexing, require separate logins for every department, and charge extra for accessibility overlays or bulk exports.

CivicPulse consolidates the entire stack into a single lightweight **Node.js 22+ / SQLite** application with zero native build dependencies:

- **One Codebase, Three Adaptive Modes:** Instantly adapts labels, navigation, and enabled workflows for **Municipalities**, **HOAs / Condo Associations**, or **Nonprofits / Membership Organizations**.
- **Built-In Accessibility Compliance:** Source-level **WCAG 2.2 Level AA & Section 508** auditing built directly into the CMS editor and site-wide scanner.
- **Unified Household & Member CRM:** One account covers classes, camps, waitlists, facility bookings, 311 work orders, online forms, public records (FOIA), and SMS/email alert subscriptions.
- **Bring Your Own Storage:** OpenAPI 3.1 REST API, PII-redacted Open Data JSON/CSV exports, static HTML failover, and **Microsoft SharePoint / Graph API** & **Google Cloud** connectors so organizations keep their files in storage they already pay for.

---

## Visual Walkthrough Guides

| Guide | What It Covers |
| :--- | :--- |
| **[Citizen Portal & Adaptive Modes](Citizen-Portal-and-Adaptive-Modes)** | Public homepage, emergency alert banners, instant cross-module search, and switching cleanly between **City**, **HOA**, and **Nonprofit** interfaces. |
| **[Meetings, Agendas & Public Comment](Meetings-Agendas-and-Public-Comment)** | Boards & commissions, accessible HTML agenda packets, staff reports, roll-call vote tallies, `.ics` calendar feeds, and citizen written testimony. |
| **[Resident CRM & Program Registration](Resident-CRM-and-Program-Registration)** | Self-service resident accounts, household dependents, automatic resident vs. non-resident pricing, waitlist auto-promotion, facility bookings, and staff 360° CRM segment broadcasts. |
| **[Admin Studio & WCAG 2.2 AA Auditor](Admin-Studio-and-WCAG-Auditor)** | Role-based access control (RBAC), editorial workflow (`Draft → In Review → Published`), revision rollback, executive TCO dashboard, and automated WCAG 2.2 AA scanning. |
| **[Zero-Lock-In Portability & Deployment](Zero-Lock-In-Portability-and-Deployment)** | Microsoft SharePoint / Graph sync, Google Cloud Run / Fly.io / Render blueprints, static GCS/CDN failover, and hardened `DEMO_MODE=1` sandbox deployment. |

---

## 60-Second Local Quick Start

```bash
git clone https://github.com/exultia-tech/civicpulse.git
cd civicpulse
npm install
npm start
```

Open **`http://127.0.0.1:3080/`** for the Citizen Portal and **`http://127.0.0.1:3080/admin`** for the Staff Admin CMS Studio (the sample *City of Civic Falls* dataset seeds automatically on first boot).

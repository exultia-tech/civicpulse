# Legacy Civic SaaS → CivicPulse Feature & Migration Mapping

This reference guide maps common proprietary municipal web, agenda, communication, 311, records, accessibility, and recreation SaaS modules to their built-in **CivicPulse** equivalents, REST API endpoints, and SQLite database tables.

> *Note: CivicPulse is an independent GNU GPLv3-licensed (GPL-3.0-or-later) open-source project. Third-party product names below are referenced solely to help municipal IT staff, clerks, and evaluators map legacy features during migrations.*

---

## 1. Core Module-by-Module Feature Mapping

| Proprietary Module / Tool | CivicPulse Equivalent | Portal / Admin View | Primary REST Endpoints | Database Tables |
| :--- | :--- | :--- | :--- | :--- |
| **Granicus `govAccess` / `OpenCities` CMS** | Structured CMS Pages, Accessible Block Inserter, Editorial Workflow (`draft → in_review → published → archived`), Revision History & One-Click Rollback | `#page/:slug`, `#pages` · `/admin` → **Pages & Workflow** | `GET/POST /api/v1/pages`, `PUT/DELETE /api/v1/pages/:id`, `POST /api/v1/pages/:id/rollback` | `pages`, `page_revisions` |
| **Granicus `govMeetings` / `Legistar` / `IQM2` (`MinuteTraq`)** | Boards & Commissions, Multi-Year Searchable Agendas & Staff Reports, Roll-Call Vote Tallies (`Aye/Nay/Abstain`), HTML Minutes, Online Citizen Testimony, `.ics` Calendar Feeds, Optional Read-Only PDF Archive Vault | `#meetings`, `#meetings/:id` · `/admin` → **Agendas, Minutes & Votes** | `GET/POST /api/v1/meetings`, `GET/PUT/DELETE /api/v1/meetings/:id`, `POST /api/v1/meetings/:id/agenda-items`, `PUT /api/v1/agenda-items/:id`, `POST /api/v1/meetings/:id/comments`, `GET /feeds/meetings/:id.ics`, `GET /api/v1/archive/vault` | `meetings`, `agenda_items`, `public_comments` |
| **Granicus `govDelivery` / GovWeb `Looped In`** | Topic-Based Email & SMS Subscriptions, Broadcast Composer, Auto-Fan-Out on Alerts / News / Agendas / Bids / Jobs, Delivery Outbox (SMTP / Twilio / Cloud Pub/Sub adapter ready) | `#subscribe` · `/admin` → **Alerts & Broadcasts** | `GET /api/v1/subscriptions/topics`, `POST /api/v1/subscriptions`, `GET /api/v1/subscribers`, `GET/POST /api/v1/broadcasts` | `subscription_topics`, `subscribers`, `broadcasts` |
| **Granicus `govService` / `SeeClickFix` (311)** | Citizen 311 Service Request Intake, Automatic Department Routing, Public Ticket Tracker (`SR-YYYY-XXXX`), Staff Triage & Resolution Queue | `#services` · `/admin` → **311 & FOIA Cases** | `GET/POST /api/v1/service-requests`, `PATCH /api/v1/service-requests/:id` | `service_requests` |
| **Granicus `GovQA` (Public Records / FOIA)** | Public Records / FOIA Intake, Automatic 5-Business-Day Statutory SLA Calculation, Status Tracking (`FOIA-YYYY-XXXX`), Public Reading Room Releases | `#foia` · `/admin` → **311 & FOIA Cases** | `GET/POST /api/v1/foia`, `PATCH /api/v1/foia/:id` | `foia_requests` |
| **GovWeb Forms / Granicus `OpenForms`** | JSON-Schema Dynamic Form Builder, Accessible Citizen Renderer, Reference Receipts (`FRM-YYYY-XXXX`), Staff Submissions Inbox | `#forms` · `/admin` → **Online Form Builder** | `GET/POST /api/v1/forms`, `POST /api/v1/forms/:slug/submit`, `GET /api/v1/form-submissions`, `PATCH /api/v1/form-submissions/:id` | `forms`, `form_submissions` |
| **GovWeb Alerts** | Site-Wide Emergency / Warning / Info Banners, One-Click Active Toggle, Simultaneous SMS/Email Alert Broadcast | Top portal banner · `/admin` → **Emergency Alerts** | `GET/POST /api/v1/alerts`, `PATCH/DELETE /api/v1/alerts/:id`, `GET /feeds/alerts.xml` | `alerts` |
| **GovWeb Menus** | Primary, Footer, and Quick-Links Hierarchical Navigation Manager | Top navbar & footer · `/admin` → **Menus & Navigation** | `GET/POST /api/v1/menus`, `DELETE /api/v1/menus/:id` | `menu_items` |
| **GovWeb News Releases / Press Room** | Municipal News & Press Releases with Sanitized HTML, RSS 2.0 Syndication, and Optional Subscriber Broadcast | `#news` · `/admin` → **Civic Apps** | `GET/POST /api/v1/news`, `DELETE /api/v1/news/:id`, `GET /feeds/news.xml` | `news_releases` |
| **GovWeb Bids & RFPs** | Open Procurement Solicitations, Online Vendor Proposal Intake (`BID-SUB-*`), Award Tracking, RSS 2.0 & CSV Export | `#bids` · `/admin` → **Civic Apps** | `GET/POST /api/v1/bids`, `PUT/DELETE /api/v1/bids/:id`, `POST /api/v1/bids/:id/submissions`, `GET /api/v1/bid-submissions`, `GET /feeds/bids.xml` | `bids`, `bid_submissions` |
| **GovWeb Jobs & Careers** | Municipal Job Postings, Online Candidate Applications (`APP-*`), Applicant Review Queue, CSV Export | `#jobs` · `/admin` → **Civic Apps** | `GET/POST /api/v1/jobs`, `DELETE /api/v1/jobs/:id`, `POST /api/v1/jobs/:id/apply`, `GET /api/v1/job-applications` | `jobs`, `job_applications` |
| **GovWeb Calendar** | Unified Community Events + Legislative Meetings Calendar with RFC 5545 iCalendar Export | `#calendar` · `/admin` → **Civic Apps** | `GET/POST /api/v1/calendar`, `DELETE /api/v1/calendar/:id`, `GET /feeds/calendar.ics` | `calendar_events`, `meetings` |
| **GovWeb Facilities & Parks** | Parks, Venues & Municipal Facilities Directory with ADA Metadata and Integrated Online Pavilion/Room Booking (Double-Booking Conflict Prevention) | `#facilities` · `/admin` → **Civic Apps** & **Classes, Rosters & Bookings** | `GET/POST /api/v1/facilities`, `DELETE /api/v1/facilities/:id`, `POST /api/v1/facilities/:id/book`, `GET /api/v1/bookings`, `PATCH /api/v1/bookings/:id` | `facilities`, `facility_bookings` |
| **GovWeb Staff Directory & Resource Directory** | Elected Officials & Staff Directory plus Categorized Public Documents / Accessible HTML Summaries | `#directory`, `#resources` · `/admin` → **Civic Apps** | `GET/POST /api/v1/staff`, `GET/POST /api/v1/resources` | `staff_directory`, `resources` |
| **AudioEye / Monsido / Siteimprove Overlays** | Built-In Source-Level **WCAG 2.2 Level AA & Section 508 Auditor** (Pre-Publish Editor Check + One-Click Site-Wide Scanner) | `/admin` → **WCAG 2.2 AA Auditor** | `POST /api/v1/accessibility/audit-html`, `POST /api/v1/accessibility/audit-site` | `pages.wcag_score`, `pages.wcag_issues_json` |
| **CivicRec / ActiveNet / Eventbrite** | Unified Resident & Household CRM, Dependent Profiles, Automatic Resident vs. Non-Resident Pricing (`RESIDENT_ZIPS` / `RESIDENT_CITY`), Capacity & Automatic FIFO Waitlist Promotion, Digital Waivers, Attendance Check-In, Targeted CRM Segment Broadcasts | `#programs`, `#account` · `/admin` → **CRM 360°** & **Classes, Rosters & Bookings** | `POST /api/v1/member/register`, `POST /api/v1/member/login`, `GET /api/v1/member/activity`, `GET/POST /api/v1/programs`, `POST /api/v1/programs/:id/register`, `POST /api/v1/registrations/:id/cancel`, `GET /api/v1/programs/:id/roster`, `PATCH /api/v1/registrations/:id/checkin`, `GET/PATCH /api/v1/crm/members/:id`, `POST /api/v1/crm/segment-broadcast` | `members`, `member_sessions`, `household_members`, `programs`, `registrations` |

---

## 2. Staff RBAC Mapping

| Typical Municipal Role | CivicPulse Role | Access Scope |
| :--- | :--- | :--- |
| IT Director / Webmaster | `admin` | Full system access: users, global site settings, org presets (`city`/`hoa`/`nonprofit`), page deletion, exports |
| Communications / Web Editor | `editor` | Publish/rollback CMS pages, alerts, news, menus, form builder, community & CRM segment broadcasts |
| City Clerk / Board Secretary | `clerk` | Schedule meetings, add agenda items, record roll-call votes, publish minutes, manage FOIA queue |
| Department Lead (Public Works, Parks, etc.) | `department_lead` | Draft CMS pages (routed to `in_review`), manage 311 tickets, bids, jobs, facilities, programs, rosters, CRM dossiers |
| Auditor / Council Observer | `viewer` | Read-only audit & reporting access |

---

## 3. Exiting Legacy Vendors Without Re-Locking Data

Every record inside CivicPulse can be exported or connected to agency-owned storage at any time:

- **Bring Your Own Document Storage:** Instead of storing gigabytes of historical PDFs inside a proprietary vendor platform, host documents in existing **Microsoft 365 / SharePoint Online** document libraries (see `deploy/sharepoint/graph-sync.mjs` and `/api/v1/integrations/sharepoint-plan`) or **Google Cloud Storage / S3**, and store lightweight metadata/links in CivicPulse.
- **Full Open-Data Exports:**
  - `GET /api/v1/export/json` — complete portable JSON archive (with private citizen email/phone fields automatically stripped)
  - `GET /api/v1/export/csv/:module` — direct CSV downloads for `bids`, `jobs`, `meetings`, `staff`, `facilities`, `resources`, `service_requests`, and public `foia_requests`
  - `npm run export:static` / `POST /api/v1/export/static` — builds a standalone static HTML + JSON disaster-recovery failover site for Cloud Storage, CDN, or SharePoint
- **Open Standards Feeds:** `/api/v1/openapi.json` (OpenAPI 3.1), `/feeds/news.xml`, `/feeds/alerts.xml`, `/feeds/bids.xml` (RSS 2.0), and `/feeds/calendar.ics` (RFC 5545).

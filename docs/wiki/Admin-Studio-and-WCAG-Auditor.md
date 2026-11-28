# Staff Admin CMS Studio & WCAG 2.2 AA Auditor

The Staff Admin Studio (`/admin`) provides a clean workspace protected by **PBKDF2-SHA512** password hashing, `HttpOnly; SameSite=Lax; Secure` session cookies, per-session **CSRF tokens**, and five-tier **Role-Based Access Control (RBAC)**.

---

## 1. Executive Dashboard, TCO Savings & Immutable Audit Log

![CivicPulse Admin Dashboard & TCO Savings](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/07-admin-dashboard-tco.png)

- **Executive KPIs:** Displays live published/in-review CMS page counts, average published WCAG 2.2 AA score, open 311 tickets, active subscribers, and real-time annual/5-year savings compared against legacy municipal SaaS contracts.
- **Editorial Workflow Queue:** Department leads draft pages and submit them for review (`draft → in_review`); Web Editors and Admins approve and publish (`published`), with automatic versioned **Revision History & One-Click Rollback** (`POST /api/v1/pages/:id/rollback`).
- **Immutable Audit Log:** Records every login, page publication, rollback, vote entry, 311/FOIA status change, broadcast, and settings update with actor, role, timestamp, and target entity.

### RBAC Roles
| Role | Capabilities |
| :--- | :--- |
| `admin` | Full access: users, global site settings, org presets, publishing, deletions, exports |
| `editor` | Publish/rollback CMS pages, alerts, news, menus, form builder, community alert & CRM broadcasts |
| `clerk` | Schedule meetings, manage agenda items, record roll-call votes, publish minutes, manage FOIA queue |
| `department_lead` | Draft CMS pages (routed to `in_review`), manage 311 tickets, bids, jobs, facilities, classes, CRM dossiers |
| `viewer` | Read-only staff audit & reporting access |

---

## 2. Built-In WCAG 2.2 Level AA & Section 508 Auditor

![Automated WCAG 2.2 AA & Section 508 Compliance Auditor](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/08-admin-wcag-auditor.png)

Instead of paying thousands per year for JavaScript accessibility overlays that do not fix underlying markup, CivicPulse audits actual HTML at the source (`src/lib/accessibility.mjs`):
- **Pre-Publish Live Check (`POST /api/v1/accessibility/audit-html`):** Scores content as editors write.
- **One-Click Site-Wide Scanner (`POST /api/v1/accessibility/audit-site`):** Scans every CMS page and news release, checking missing/empty `alt` text, skipped heading hierarchy (e.g., `<h2>` jumping to `<h4>`), non-descriptive links ("click here"), missing table headers/captions, and empty buttons/headings.
- **Direct Jump to Fix:** Every flagged item provides an **Open in Editor** button so staff can remediate issues directly in the source HTML.
- **Defense-in-Depth HTML Sanitization:** Both server-side (`src/lib/sanitizer.mjs`) and client-side (`DOMPurify` / Sanitizer API) allowlists strip dangerous scripts, event handlers, and unsafe URL schemes.

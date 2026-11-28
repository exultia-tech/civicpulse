# Resident CRM & Program Registration

Instead of forcing residents or members to juggle separate accounts across recreation software (CivicRec/ActiveNet), 311 apps (SeeClickFix), form tools, and newsletter lists, CivicPulse provides a **single unified Household & Member CRM** shared across every civic module.

---

## 1. Classes, Camps, Workshops & Community Events (`#programs`)

![Classes, Camps & Community Events Catalog](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/05-programs-classes-waitlist.png)

**Built-in Registration Features:**
- **Automatic Resident vs. Non-Resident Pricing:** Verified residents automatically see and pay resident fees while out-of-district guests receive non-resident pricing (configured via `RESIDENT_ZIPS` and `RESIDENT_CITY` env vars).
- **Live Seat Counts & Automatic Waitlist Overflow:** Once a program reaches capacity, additional registrations automatically enter `waitlisted` status.
- **Automatic Waitlist Promotion:** When a confirmed seat is cancelled (`POST /api/v1/registrations/:id/cancel`), CivicPulse automatically promotes the next waitlisted participant in FIFO order to `confirmed`.
- **Digital Participation Waivers & Duplicate Prevention:** Requires waiver acceptance and blocks duplicate active enrollments for the same participant.

---

## 2. Unified Resident & Household Account (`#account`)

![Unified Resident & Household CRM Account](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/06-member-crm-account.png)

A single signed-in profile (`ogw_member_session`, separate from staff admin sessions) lets a resident or homeowner:
- Verify residency / unit or lot number and update contact details.
- Manage **Household Dependents** (spouses, children, birth years, allergy/medical notes) for one-click enrollment into youth sports, swim lessons, or camps.
- Track all **Class Registrations**, **Facility & Pavilion Bookings** (with automatic double-booking conflict detection), **311 Service Requests**, **Form Submissions**, **FOIA Requests**, and **Alert Topic Subscriptions** in one timeline.

---

## 3. Staff CRM 360° Directory & Targeted Segment Outreach (`/admin` → CRM)

![Staff CRM 360° Directory & Segment Broadcast](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/09-admin-crm-360.png)

Staff with `department_lead` or `editor` roles can:
- Search households by name, email, street address, or CRM tag and open a complete **360° Activity Dossier** (dependents, enrollments, facility reservations, 311 tickets, forms, FOIA, subscriptions).
- Manage program rosters and mark **attendance check-ins** (`PATCH /api/v1/registrations/:id/checkin`).
- Send **Targeted Segment Broadcasts** (email/SMS) directly to `All CRM Accounts`, `Verified Residents`, `Dues Reminder`, `Specific Class Roster` (e.g., rain-out alert for Saturday Youth Soccer), or `CRM Tag`—without exporting CSVs between disconnected vendors.

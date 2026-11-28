# Meetings, Agendas & Public Comment

CivicPulse replaces proprietary meeting portals (such as Granicus `govMeetings` / IQM2 / Legistar) with fast, mobile-friendly, search-engine-indexable HTML agendas, staff reports, roll-call votes, and online public testimony.

![Public Meetings, Agendas, Staff Reports & Votes](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/04-meetings-agendas.png)

---

## How It Works

### 1. Filterable Multi-Year Legislative Archive (`#meetings`)
- Filter meetings by **Year**, **Governing Body / Board / Commission**, or **Full-Text Keyword** across meeting titles, packet summaries, agenda item titles, department names, and archived staff reports.
- Supports pagination (`GET /api/v1/meetings?year=&body=&q=&page=&limit=`) so multi-decade archives with thousands of meetings stay fast.

### 2. Accessible Meeting Packets & Roll-Call Votes (`#meetings/:id`)
Each meeting page displays:
- Date, time, governing body, location, status badge, and direct links to video/audio or archived packet/minutes PDFs.
- Structured **Agenda Items table** showing item numbers, presenters, department recommendations, expandable **Full Staff Reports**, attachment links, **Roll-Call Vote Tallies** (`Aye · Nay · Abstain`), and outcomes (`Passed`, `Failed`, `Tabled`, `Pending`, `Informational`).
- Sanitized HTML **Official Meeting Minutes** rendered cleanly without forcing residents to download giant scanned PDFs on mobile phones.

### 3. Online Citizen Public Comment
- Residents click **Submit Public Comment** to attach written testimony either to the meeting generally or to a specific agenda item, tagging their position (`Support`, `Oppose`, `Neutral`).
- Protected with silent honeypot spam filtering and stored directly alongside the official meeting record (`POST /api/v1/meetings/:id/comments`).

### 4. Open Calendar & Data Standards
- **Per-meeting or full-agency iCalendar feeds:** `/feeds/meetings/:id.ics` and `/feeds/calendar.ics` (RFC 5545).
- **One-click CSV & Open-Data JSON exports:** `/api/v1/export/csv/meetings` and `/api/v1/export/json`.
- **Optional Read-Only Archive Vault:** Set `CIVICPULSE_ARCHIVE_DIR` to serve legacy exported JSON/CSV manifests and offline PDFs safely with strict realpath containment and path-traversal protection.

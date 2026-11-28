# Citizen Portal & Universal Adaptive Modes

CivicPulse is designed around a **universal civic core** (`src/lib/presets.mjs`) that adapts terminology, navigation menus, search prompts, quick-action tiles, and active modules to match the organization running it—without duplicating code or templates.

---

## 1. Municipality / Local Government Mode (`city`)

The default municipal layout puts emergency alerts, unified full-site search, top resident services, and live transparency metrics front and center.

![CivicPulse Municipality Mode](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/01-citizen-portal-city.png)

**Highlights:**
- **Emergency & Public Alert Banners:** Severity-styled (`emergency`, `warning`, `info`) with ARIA live regions and optional simultaneous SMS/email fan-out.
- **Unified Full-Site Instant Search:** Queries CMS pages, news releases, meeting agendas, staff reports, classes, bids, jobs, parks, facilities, forms, and staff directory in one call (`/api/v1/search`).
- **Progressive Accessibility:** Skip links, semantic landmarks, responsive accessible tables, native `<dialog>` modals, and multilingual UI switcher (`English`, `Español`, `Français`).

---

## 2. HOA / Condo Association Mode (`hoa`)

Switching the preset to **HOA / Condo** transforms the exact same database and APIs into a homeowner-owned community association portal:
- *311 Service Requests* → **Maintenance & Work Orders**
- *Online Forms & Permits* → **ARC & Amenity Forms**
- *Parks & Facilities* → **Clubhouse, Pool & Amenities**
- *Agendas & Minutes* → **Board Meetings & Minutes**
- *My Resident Account* → **My Homeowner Account** (with Unit/Lot verification and dues status)

![CivicPulse HOA Mode](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/02-adaptive-mode-hoa.png)

---

## 3. Nonprofit / Membership Organization Mode (`nonprofit`)

Switching to **Nonprofit / Org** adapts CivicPulse for foundations, chambers of commerce, arts guilds, or civic clubs:
- *Classes, Camps & Events* → **Workshops, Classes & Events**
- *Public Records (FOIA)* → **Transparency & Form 990 Requests**
- *311 Service Requests* → **Member Help Desk**
- *Online Forms* → **Volunteer & Grant Forms**

![CivicPulse Nonprofit Mode](https://raw.githubusercontent.com/exultia-tech/civicpulse/main/docs/screenshots/03-adaptive-mode-nonprofit.png)

---

### Configuring the Default Preset
Administrators can set the organization's default mode (`city`, `hoa`, or `nonprofit`) and selectively toggle individual modules under **Staff Admin Studio → Settings** (`site_settings.org_preset` and `enabled_modules_json`). Visitors can also preview modes dynamically via the top banner selector.

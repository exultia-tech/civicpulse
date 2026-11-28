import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../..');
export const DEFAULT_DB_PATH = process.env.OPENGOVWEB_DB || path.join(ROOT_DIR, 'data', 'opengovweb.sqlite');

let _db = null;

export function getDb(dbPath = DEFAULT_DB_PATH) {
  if (_db && _db._path === dbPath) return _db;
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db._path = dbPath;
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  _db = db;
  return db;
}

export function closeDb() {
  if (_db) {
    try { _db.close(); } catch {}
    _db = null;
  }
}

export function initSchema(db) {
  db.exec(`
    -- Site configuration & multi-site / branding settings
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- RBAC Users (Admin, Editor, Clerk, Department Lead, Viewer)
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','editor','clerk','department_lead','viewer')),
      department TEXT NOT NULL DEFAULT 'Administration',
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Signed Sessions
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      csrf_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Dynamic Navigation Menus (GovWeb Menus)
    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location TEXT NOT NULL DEFAULT 'primary' CHECK(location IN ('primary','footer','quick_links')),
      parent_id INTEGER REFERENCES menu_items(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      url TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      visible INTEGER NOT NULL DEFAULT 1
    );

    -- CMS Pages (govAccess / OpenCities) with Approval Workflow
    CREATE TABLE IF NOT EXISTS pages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL DEFAULT 'General Government',
      template TEXT NOT NULL DEFAULT 'standard' CHECK(template IN ('standard','department','landing','service-guide')),
      content_html TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','in_review','published','archived')),
      author_id INTEGER REFERENCES users(id),
      reviewer_id INTEGER REFERENCES users(id),
      wcag_score INTEGER NOT NULL DEFAULT 100,
      wcag_issues_json TEXT NOT NULL DEFAULT '[]',
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Page Revision History & Rollback
    CREATE TABLE IF NOT EXISTS page_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      page_id INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      version_num INTEGER NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      content_html TEXT NOT NULL,
      status TEXT NOT NULL,
      editor_name TEXT NOT NULL,
      change_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Emergency & Public Alerts (GovWeb Alerts)
    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info' CHECK(severity IN ('emergency','warning','info')),
      link_label TEXT NOT NULL DEFAULT '',
      link_url TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      created_by TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- News Releases & Press Room (GovWeb News Releases)
    CREATE TABLE IF NOT EXISTS news_releases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'City News',
      summary TEXT NOT NULL,
      body_html TEXT NOT NULL,
      author_name TEXT NOT NULL DEFAULT 'Public Information Office',
      status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published','archived')),
      published_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Public Meetings (govMeetings / Legistar / Agendas & Minutes)
    CREATE TABLE IF NOT EXISTS meetings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_id TEXT NOT NULL DEFAULT '',
      year INTEGER NOT NULL DEFAULT 2026,
      body_name TEXT NOT NULL,
      meeting_type TEXT NOT NULL DEFAULT 'Regular Meeting',
      title TEXT NOT NULL,
      meeting_date TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '18:00',
      location TEXT NOT NULL DEFAULT 'City Hall Council Chambers, 100 Civic Plaza',
      video_url TEXT NOT NULL DEFAULT '',
      agenda_url TEXT NOT NULL DEFAULT '',
      packet_url TEXT NOT NULL DEFAULT '',
      brief_minutes_url TEXT NOT NULL DEFAULT '',
      minutes_pdf_url TEXT NOT NULL DEFAULT '',
      local_minutes_path TEXT NOT NULL DEFAULT '',
      packet_summary TEXT NOT NULL DEFAULT '',
      minutes_html TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','in_progress','completed','cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Agenda Items & Legislative Votes
    CREATE TABLE IF NOT EXISTS agenda_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      item_number TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Regular Business',
      department TEXT NOT NULL DEFAULT '',
      presenter TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      recommendation TEXT NOT NULL DEFAULT '',
      financial_impact TEXT NOT NULL DEFAULT '',
      staff_report TEXT NOT NULL DEFAULT '',
      legifile_id TEXT NOT NULL DEFAULT '',
      legifile_url TEXT NOT NULL DEFAULT '',
      media_position TEXT NOT NULL DEFAULT '',
      attachments_json TEXT NOT NULL DEFAULT '[]',
      vote_ayes INTEGER NOT NULL DEFAULT 0,
      vote_nays INTEGER NOT NULL DEFAULT 0,
      vote_abstains INTEGER NOT NULL DEFAULT 0,
      outcome TEXT NOT NULL DEFAULT 'Pending' CHECK(outcome IN ('Pending','Passed','Failed','Tabled','Informational')),
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    -- Public Comments submitted by citizens on Meeting Agendas
    CREATE TABLE IF NOT EXISTS public_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      agenda_item_id INTEGER REFERENCES agenda_items(id) ON DELETE SET NULL,
      citizen_name TEXT NOT NULL,
      citizen_email TEXT NOT NULL DEFAULT '',
      position TEXT NOT NULL DEFAULT 'Neutral' CHECK(position IN ('Support','Oppose','Neutral')),
      comment_text TEXT NOT NULL,
      approved INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Community & Municipal Calendar (GovWeb Calendar)
    CREATE TABLE IF NOT EXISTS calendar_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Community',
      event_date TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '09:00',
      end_time TEXT NOT NULL DEFAULT '11:00',
      location TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      all_day INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Bids & RFPs (GovWeb Bids)
    CREATE TABLE IF NOT EXISTS bids (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bid_number TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      department TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Construction',
      estimated_value TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      open_date TEXT NOT NULL,
      close_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed','awarded','cancelled')),
      awarded_vendor TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Vendor Bid Proposals
    CREATE TABLE IF NOT EXISTS bid_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bid_id INTEGER NOT NULL REFERENCES bids(id) ON DELETE CASCADE,
      vendor_name TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      proposed_amount TEXT NOT NULL,
      proposal_notes TEXT NOT NULL DEFAULT '',
      submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Municipal Jobs & Careers (GovWeb Jobs)
    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      department TEXT NOT NULL,
      employment_type TEXT NOT NULL DEFAULT 'Full-Time',
      salary_range TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'City Hall',
      description TEXT NOT NULL,
      requirements TEXT NOT NULL DEFAULT '',
      close_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed','filled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Job Applications
    CREATE TABLE IF NOT EXISTS job_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      applicant_name TEXT NOT NULL,
      applicant_email TEXT NOT NULL,
      applicant_phone TEXT NOT NULL DEFAULT '',
      cover_letter TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'received' CHECK(status IN ('received','reviewing','interview','offered','archived')),
      submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Public Facilities & Parks (GovWeb Facilities)
    CREATE TABLE IF NOT EXISTS facilities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      facility_type TEXT NOT NULL DEFAULT 'Park',
      address TEXT NOT NULL,
      hours TEXT NOT NULL DEFAULT 'Mon-Sun 6:00 AM - 10:00 PM',
      phone TEXT NOT NULL DEFAULT '',
      amenities TEXT NOT NULL DEFAULT '',
      ada_features TEXT NOT NULL DEFAULT 'Wheelchair accessible entrances, paved pathways, accessible restrooms',
      reservable INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Staff & Elected Officials Directory (GovWeb Staff Directory)
    CREATE TABLE IF NOT EXISTS staff_directory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      title TEXT NOT NULL,
      department TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      office_location TEXT NOT NULL DEFAULT 'City Hall',
      is_elected INTEGER NOT NULL DEFAULT 0,
      bio TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    -- Resource Directory & Document Center (GovWeb Resource Directory)
    CREATE TABLE IF NOT EXISTS resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Ordinances & Codes',
      department TEXT NOT NULL DEFAULT 'Administration',
      resource_type TEXT NOT NULL DEFAULT 'Document',
      description TEXT NOT NULL,
      url_or_path TEXT NOT NULL DEFAULT '',
      html_accessible_summary TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Dynamic Form Builder (GovWeb Forms / Granicus OpenForms)
    CREATE TABLE IF NOT EXISTS forms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'Administration',
      description TEXT NOT NULL DEFAULT '',
      fields_json TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Dynamic Form Submissions
    CREATE TABLE IF NOT EXISTS form_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      form_id INTEGER NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
      reference_code TEXT UNIQUE NOT NULL,
      submitter_name TEXT NOT NULL DEFAULT '',
      submitter_email TEXT NOT NULL DEFAULT '',
      data_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_review','completed','archived')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 311 Citizen Service Requests (govService)
    CREATE TABLE IF NOT EXISTS service_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT UNIQUE NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      location_address TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'Public Works',
      priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
      status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','assigned','in_progress','resolved','closed')),
      reporter_name TEXT NOT NULL,
      reporter_email TEXT NOT NULL DEFAULT '',
      reporter_phone TEXT NOT NULL DEFAULT '',
      staff_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- FOIA / Public Records Requests (Granicus GovQA / Public Records)
    CREATE TABLE IF NOT EXISTS foia_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_code TEXT UNIQUE NOT NULL,
      requester_name TEXT NOT NULL,
      requester_email TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'City Clerk',
      subject TEXT NOT NULL,
      details TEXT NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'received' CHECK(status IN ('received','gathering','legal_review','fulfilled','denied')),
      response_notes TEXT NOT NULL DEFAULT '',
      is_public_release INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- govDelivery / GovWeb "Looped In" Notification Topics
    CREATE TABLE IF NOT EXISTS subscription_topics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      description TEXT NOT NULL DEFAULT ''
    );

    -- Subscribers
    CREATE TABLE IF NOT EXISTS subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT,
      phone TEXT,
      channel TEXT NOT NULL DEFAULT 'email' CHECK(channel IN ('email','sms','both')),
      topics_json TEXT NOT NULL DEFAULT '[]',
      verified INTEGER NOT NULL DEFAULT 1,
      unsubscribe_token TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Broadcasts & Delivery Outbox
    CREATE TABLE IF NOT EXISTS broadcasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic_slug TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'email',
      recipient_count INTEGER NOT NULL DEFAULT 0,
      delivery_provider TEXT NOT NULL DEFAULT 'local-outbox',
      status TEXT NOT NULL DEFAULT 'sent',
      sent_by TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Immutable Audit Trail
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'system',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Unified Resident / Homeowner / Member CRM Profiles
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      street_address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      postal_code TEXT NOT NULL DEFAULT '',
      unit_or_lot TEXT NOT NULL DEFAULT '',
      is_verified_resident INTEGER NOT NULL DEFAULT 0,
      membership_tier TEXT NOT NULL DEFAULT 'Resident',
      dues_status TEXT NOT NULL DEFAULT 'exempt' CHECK(dues_status IN ('current','due','exempt')),
      tags TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Separate Member Sessions (isolated from staff admin sessions)
    CREATE TABLE IF NOT EXISTS member_sessions (
      token TEXT PRIMARY KEY,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      csrf_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Household / Family Dependents (for youth rec classes, pool passes, waivers)
    CREATE TABLE IF NOT EXISTS household_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      relationship TEXT NOT NULL DEFAULT 'Child/Dependent',
      birth_year INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Classes, Recreation Programs, Community Events & Workshops (CivicRec / ActiveNet / Eventbrite replacement)
    CREATE TABLE IF NOT EXISTS programs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Recreation',
      department TEXT NOT NULL DEFAULT 'Recreation, Parks, Historic & Cultural Affairs',
      facility_name TEXT NOT NULL DEFAULT '',
      instructor TEXT NOT NULL DEFAULT '',
      schedule_text TEXT NOT NULL DEFAULT '',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL DEFAULT '',
      age_group TEXT NOT NULL DEFAULT 'All Ages',
      capacity INTEGER NOT NULL DEFAULT 20,
      resident_fee_cents INTEGER NOT NULL DEFAULT 0,
      nonresident_fee_cents INTEGER NOT NULL DEFAULT 0,
      waiver_text TEXT NOT NULL DEFAULT 'I acknowledge the risks of participation and agree to abide by facility safety policies.',
      description TEXT NOT NULL DEFAULT '',
      members_only INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed','cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Program / Class / Event Registrations (with automatic waitlist & check-in)
    CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      confirmation_code TEXT UNIQUE NOT NULL,
      program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      household_member_id INTEGER REFERENCES household_members(id) ON DELETE SET NULL,
      participant_name TEXT NOT NULL,
      fee_cents INTEGER NOT NULL DEFAULT 0,
      pricing_tier TEXT NOT NULL DEFAULT 'resident',
      payment_status TEXT NOT NULL DEFAULT 'paid' CHECK(payment_status IN ('paid','free','pending','refunded')),
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed','waitlisted','cancelled')),
      waiver_accepted INTEGER NOT NULL DEFAULT 1,
      checked_in INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Facility & Amenity Reservations tied to CRM Accounts
    CREATE TABLE IF NOT EXISTS facility_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_code TEXT UNIQUE NOT NULL,
      facility_id INTEGER NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      booking_date TEXT NOT NULL,
      time_slot TEXT NOT NULL DEFAULT 'Afternoon (1:00 PM – 5:00 PM)',
      event_purpose TEXT NOT NULL,
      guest_count INTEGER NOT NULL DEFAULT 25,
      fee_cents INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled')),
      staff_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe migrations for existing SQLite databases created before IQM2 archive columns were added
  const ensureColumns = (table, cols) => {
    const existing = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const [name, def] of cols) {
      if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def};`);
    }
  };
  ensureColumns('meetings', [
    ['external_id', "TEXT NOT NULL DEFAULT ''"],
    ['year', 'INTEGER NOT NULL DEFAULT 2026'],
    ['meeting_type', "TEXT NOT NULL DEFAULT 'Regular Meeting'"],
    ['agenda_url', "TEXT NOT NULL DEFAULT ''"],
    ['packet_url', "TEXT NOT NULL DEFAULT ''"],
    ['brief_minutes_url', "TEXT NOT NULL DEFAULT ''"],
    ['minutes_pdf_url', "TEXT NOT NULL DEFAULT ''"],
    ['local_minutes_path', "TEXT NOT NULL DEFAULT ''"]
  ]);
  ensureColumns('agenda_items', [
    ['department', "TEXT NOT NULL DEFAULT ''"],
    ['financial_impact', "TEXT NOT NULL DEFAULT ''"],
    ['staff_report', "TEXT NOT NULL DEFAULT ''"],
    ['legifile_id', "TEXT NOT NULL DEFAULT ''"],
    ['legifile_url', "TEXT NOT NULL DEFAULT ''"],
    ['media_position', "TEXT NOT NULL DEFAULT ''"],
    ['attachments_json', "TEXT NOT NULL DEFAULT '[]'"]
  ]);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_meetings_year_body ON meetings(year, body_name, meeting_date);
    CREATE INDEX IF NOT EXISTS idx_agenda_items_meeting ON agenda_items(meeting_id);
  `);
}

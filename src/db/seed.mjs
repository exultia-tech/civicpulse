import crypto from 'node:crypto';
import { getDb, closeDb } from './schema.mjs';
import { hashPassword } from '../lib/auth.mjs';
import { auditHtmlAccessibility } from '../lib/accessibility.mjs';

export function seedDatabase(db = getDb(), { force = false } = {}) {
  const existingUsers = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (existingUsers > 0 && !force) {
    return { seeded: false, reason: 'already-populated' };
  }

  if (force) {
    const tables = [
      'audit_log', 'broadcasts', 'subscribers', 'subscription_topics',
      'foia_requests', 'service_requests', 'form_submissions', 'forms',
      'resources', 'staff_directory', 'facilities', 'job_applications', 'jobs',
      'bid_submissions', 'bids', 'calendar_events', 'public_comments',
      'agenda_items', 'meetings', 'news_releases', 'alerts', 'page_revisions',
      'pages', 'menu_items', 'sessions', 'users', 'site_settings'
    ];
    db.exec('PRAGMA foreign_keys = OFF;');
    for (const t of tables) db.exec(`DELETE FROM ${t};`);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  // 1. Site Settings
  const settings = [
    ['site_name', 'City of Civic Falls'],
    ['tagline', 'Open, Accessible, Citizen-First Municipal Government'],
    ['municipality_type', 'Municipal Government'],
    ['address', '100 Civic Plaza, Civic Falls, ST 54321'],
    ['phone', '(555) 234-5600'],
    ['email', 'info@civicfalls.gov'],
    ['hours', 'Monday – Friday, 8:00 AM – 5:00 PM'],
    ['emergency_phone', '911 (Emergency) · 311 (Non-Emergency Services)'],
    ['gcp_project', 'civic-falls-gov-prod'],
    ['gcp_region', 'us-central1'],
    ['sharepoint_site_url', 'https://civicfalls.sharepoint.com/sites/PublicPortal'],
    ['legacy_cms_cost_annual', '58000'],
    ['opengovweb_cloud_cost_annual', '420']
  ];
  const insertSetting = db.prepare('INSERT OR REPLACE INTO site_settings (key, value) VALUES (?, ?)');
  for (const [k, v] of settings) insertSetting.run(k, v);

  // 2. Users (RBAC)
  const insertUser = db.prepare(`
    INSERT INTO users (username, email, full_name, role, department, password_hash)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const adminId = insertUser.run('admin', 'admin@civicfalls.gov', 'Elena Vance', 'admin', 'Information Technology', hashPassword('CivicAdmin2026!')).lastInsertRowid;
  const clerkId = insertUser.run('clerk', 'clerk@civicfalls.gov', 'Marcus Holloway', 'clerk', 'City Clerk', hashPassword('CityClerk2026!')).lastInsertRowid;
  const editorId = insertUser.run('editor', 'comms@civicfalls.gov', 'Priya Patel', 'editor', 'Communications', hashPassword('WebEditor2026!')).lastInsertRowid;
  insertUser.run('publicworks', 'pw@civicfalls.gov', 'David Ortiz', 'department_lead', 'Public Works', hashPassword('DeptLead2026!'));

  // 3. Navigation Menu Items (GovWeb Menus)
  const insertMenu = db.prepare('INSERT INTO menu_items (location, parent_id, label, url, sort_order, visible) VALUES (?, ?, ?, ?, ?, 1)');
  insertMenu.run('primary', null, 'Home', '#home', 1);
  const govParent = insertMenu.run('primary', null, 'Government', '#meetings', 2).lastInsertRowid;
  insertMenu.run('primary', govParent, 'Agendas & Minutes', '#meetings', 1);
  insertMenu.run('primary', govParent, 'Staff & Officials Directory', '#directory', 2);
  insertMenu.run('primary', govParent, 'FOIA & Public Records', '#foia', 3);
  insertMenu.run('primary', govParent, 'Open Budget & Resources', '#resources', 4);

  const svcParent = insertMenu.run('primary', null, 'Services', '#services', 3).lastInsertRowid;
  insertMenu.run('primary', svcParent, '311 Service Requests', '#services', 1);
  insertMenu.run('primary', svcParent, 'Online Forms & Permits', '#forms', 2);
  insertMenu.run('primary', svcParent, 'Facilities & Parks', '#facilities', 3);
  insertMenu.run('primary', svcParent, 'Department Pages', '#pages', 4);

  const oppParent = insertMenu.run('primary', null, 'Business & Jobs', '#bids', 4).lastInsertRowid;
  insertMenu.run('primary', oppParent, 'Bids & RFPs', '#bids', 1);
  insertMenu.run('primary', oppParent, 'Municipal Careers', '#jobs', 2);

  insertMenu.run('primary', null, 'News', '#news', 5);
  insertMenu.run('primary', null, 'Calendar', '#calendar', 6);
  insertMenu.run('primary', null, 'Looped In Alerts', '#subscribe', 7);

  // Footer links
  insertMenu.run('footer', null, 'Accessibility & Section 508 Statement', '#page/accessibility-compliance', 1);
  insertMenu.run('footer', null, 'Open Data REST API (OpenAPI)', '/api/v1/openapi.json', 2);
  insertMenu.run('footer', null, 'News RSS Feed', '/feeds/news.xml', 3);
  insertMenu.run('footer', null, 'iCalendar Subscription (.ics)', '/feeds/calendar.ics', 4);
  insertMenu.run('footer', null, 'Admin CMS Studio', '/admin', 5);

  // 4. CMS Pages (govAccess / OpenCities)
  const pagesData = [
    {
      slug: 'about-civic-falls',
      title: 'About the City of Civic Falls',
      summary: 'City charter, municipal demographics, council-manager structure, and open-government commitments.',
      department: 'Administration',
      template: 'standard',
      status: 'published',
      author_id: editorId,
      reviewer_id: adminId,
      content_html: `
        <h2>Our Municipal Mission</h2>
        <p>The City of Civic Falls serves 64,200 residents with transparent local governance, dependable public infrastructure, and modern digital civic services built entirely on open-source technology.</p>
        <h2>Council-Manager Form of Government</h2>
        <p>Civic Falls operates under a Home Rule Charter adopted in 1978. Five City Council members and the Mayor establish local policy, enact ordinances, and approve the annual municipal budget, while the City Manager oversees day-to-day department operations.</p>
        <h3>Key Municipal Facts</h3>
        <table>
          <caption>City of Civic Falls Quick Facts (2026)</caption>
          <thead>
            <tr><th scope="col">Metric</th><th scope="col">Value</th><th scope="col">Source</th></tr>
          </thead>
          <tbody>
            <tr><th scope="row">Population</th><td>64,200 residents</td><td>Regional Planning Estimate</td></tr>
            <tr><th scope="row">Municipal Area</th><td>28.4 square miles</td><td>City GIS Division</td></tr>
            <tr><th scope="row">Public Parks</th><td>19 parks &amp; 42 miles of trails</td><td>Parks &amp; Recreation Dept.</td></tr>
            <tr><th scope="row">Annual Operating Budget</th><td>$78.4 Million</td><td>FY2027 Adopted Budget</td></tr>
          </tbody>
        </table>
      `
    },
    {
      slug: 'water-and-utilities',
      title: 'Water, Sewer & Stormwater Utilities',
      summary: 'Residential and commercial water rates, billing schedules, lead-service line inventory, and emergency shutoff assistance.',
      department: 'Public Works',
      template: 'service-guide',
      status: 'published',
      author_id: editorId,
      reviewer_id: adminId,
      content_html: `
        <h2>Utility Billing &amp; Service Start</h2>
        <p>Municipal water and stormwater services are billed monthly on the 1st business day. Residents starting or transferring service can submit a request online through the <strong>Online Forms</strong> portal or call Utility Billing at (555) 234-5620.</p>
        <h2>2026 Residential Utility Rate Schedule</h2>
        <table>
          <caption>Monthly Water and Sewer Base Rates</caption>
          <thead>
            <tr><th scope="col">Service Tier</th><th scope="col">Monthly Base Fee</th><th scope="col">Usage Rate (per 1,000 gal)</th></tr>
          </thead>
          <tbody>
            <tr><th scope="row">Residential 5/8&quot; Meter</th><td>$18.50</td><td>$4.25</td></tr>
            <tr><th scope="row">Senior / Low-Income Discount</th><td>$9.25</td><td>$3.10</td></tr>
            <tr><th scope="row">Commercial 1&quot; Meter</th><td>$42.00</td><td>$5.15</td></tr>
          </tbody>
        </table>
        <h2>Report a Water Main Break</h2>
        <p>For active water main breaks or low pressure emergencies, call our 24/7 dispatch line at (555) 234-5699 or submit an urgent 311 Service Request.</p>
      `
    },
    {
      slug: 'building-permits',
      title: 'Building Permits & Code Inspections',
      summary: 'Apply for residential remodeling, solar installations, commercial tenant improvements, and schedule building inspections.',
      department: 'Community Development',
      template: 'service-guide',
      status: 'published',
      author_id: editorId,
      reviewer_id: adminId,
      content_html: `
        <h2>When Is a Building Permit Required?</h2>
        <p>Permits ensure that construction complies with the 2024 International Building Code and local zoning ordinances, protecting resident safety and property value.</p>
        <ul>
          <li>Structural additions, decks over 30 inches, and accessory dwelling units (ADUs)</li>
          <li>Electrical service panel upgrades and rooftop solar photovoltaic arrays</li>
          <li>Plumbing water heater replacements and HVAC mechanical change-outs</li>
          <li>Commercial signage and tenant build-outs</li>
        </ul>
        <h2>Plan Review Turnaround Times</h2>
        <p>Standard residential solar and mechanical permits are reviewed within <strong>3 business days</strong>. Full structural plan reviews average <strong>10 business days</strong>.</p>
      `
    },
    {
      slug: 'accessibility-compliance',
      title: 'ADA Accessibility & Section 508 Compliance',
      summary: 'Our WCAG 2.2 Level AA conformance policy, automated source auditing, and accessible document accommodations.',
      department: 'Information Technology',
      template: 'standard',
      status: 'published',
      author_id: adminId,
      reviewer_id: adminId,
      content_html: `
        <h2>Commitment to Digital Accessibility</h2>
        <p>The City of Civic Falls is committed to ensuring digital accessibility for people with disabilities in accordance with Title II of the Americans with Disabilities Act (ADA), Section 508, and WCAG 2.2 Level AA.</p>
        <h2>Built-In Accessibility — Not Overlay Widgets</h2>
        <p>Rather than relying on proprietary third-party JavaScript overlays, CivicPulse enforces semantic HTML landmarks, keyboard navigation, high-contrast color tokens, native modal dialogs, and automated pre-publish WCAG scanning on every page.</p>
        <h2>Request an Accommodation</h2>
        <p>If you encounter an accessibility barrier or need a municipal record in an alternate format (Braille, large print, plain-text HTML), email our ADA Coordinator at <a href="mailto:ada@civicfalls.gov">ada@civicfalls.gov</a> or call (555) 234-5605.</p>
      `
    },
    {
      slug: 'downtown-streetscape-draft',
      title: 'Downtown Streetscape Phase II (Pending Editorial Review)',
      summary: 'Draft project announcement for Main Street protected bike lanes, ADA curb ramps, and fiber conduit.',
      department: 'Public Works',
      template: 'landing',
      status: 'in_review',
      author_id: editorId,
      reviewer_id: null,
      content_html: `
        <h2>Phase II Construction Timeline</h2>
        <p>Work begins in April 2027 along Main Street between 1st Avenue and 6th Avenue.</p>
        <h4>Detour Map Details</h4>
        <p>For the full detour schedule, <a href="/uploads/detour.pdf">click here</a>.</p>
        <p><strong>Merchant Access Remains Open</strong></p>
        <p>Sidewalks and accessible curb ramps will remain open throughout every construction phase.</p>
      `
    }
  ];

  const insertPage = db.prepare(`
    INSERT INTO pages (slug, title, summary, department, template, content_html, status, author_id, reviewer_id, wcag_score, wcag_issues_json, published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRev = db.prepare(`
    INSERT INTO page_revisions (page_id, version_num, title, summary, content_html, status, editor_name, change_note)
    VALUES (?, 1, ?, ?, ?, ?, ?, 'Initial publication')
  `);

  for (const p of pagesData) {
    const audit = auditHtmlAccessibility(p.content_html, p.title);
    const pubAt = p.status === 'published' ? '2026-11-15T14:00:00.000Z' : null;
    const pid = insertPage.run(
      p.slug, p.title, p.summary, p.department, p.template, p.content_html.trim(),
      p.status, p.author_id, p.reviewer_id, audit.score, JSON.stringify(audit.issues), pubAt
    ).lastInsertRowid;
    insertRev.run(pid, p.title, p.summary, p.content_html.trim(), p.status, 'Priya Patel');
  }

  // 5. Alerts (GovWeb Alerts)
  const insertAlert = db.prepare(`
    INSERT INTO alerts (title, message, severity, link_label, link_url, active, expires_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAlert.run(
    'Winter Snow Route & Leaf Collection Advisory',
    'Overnight parking restrictions take effect on designated Snow Routes beginning Dec 1 at 11:00 PM. Final curbside leaf pickup runs through Friday.',
    'warning',
    'View Public Works Updates',
    '#page/water-and-utilities',
    1,
    '2026-12-15T23:59:00Z',
    'Elena Vance'
  );
  insertAlert.run(
    'Emergency Water Main Boil Advisory (Standby Template)',
    'Use this pre-approved alert template to immediately notify residents and trigger Looped In SMS/Email broadcasts during an emergency water outage.',
    'emergency',
    'Water Safety Instructions',
    '#page/water-and-utilities',
    0,
    null,
    'David Ortiz'
  );

  // 6. News Releases (GovWeb News Releases)
  const insertNews = db.prepare(`
    INSERT INTO news_releases (slug, title, category, summary, body_html, author_name, status, published_at)
    VALUES (?, ?, ?, ?, ?, ?, 'published', ?)
  `);
  insertNews.run(
    'open-source-website-modernization',
    'Civic Falls Launches Open-Source Citizen Portal, Saving $57,500 Annually',
    'Technology & Transparency',
    'The City has retired its legacy proprietary CMS contract in favor of CivicPulse, eliminating vendor lock-in while achieving WCAG 2.2 AA compliance.',
    '<p>Today the City of Civic Falls officially launched its open-source municipal web platform built on CivicPulse. By moving off legacy proprietary municipal SaaS contracts to open-source cloud-native hosting, the City reduced annual web platform expenditures from $58,000/year to under $500/year in cloud infrastructure.</p><h2>What Changes for Residents</h2><p>Residents now benefit from instant search across agendas, bids, jobs, and ordinances, real-time 311 ticket tracking, native HTML accessible meeting packets, and zero third-party tracking cookies.</p>',
    'Public Information Office',
    '2026-11-24T15:00:00Z'
  );
  insertNews.run(
    'fy2027-budget-public-hearing',
    'City Council Schedules FY2027 Proposed Budget Public Hearing for Dec 8',
    'Finance & Governance',
    'Residents may review the open-data budget summary online and submit written public comment prior to the December 8 Council meeting.',
    '<p>The Civic Falls City Council will hold a public hearing on the proposed $78.4M Fiscal Year 2027 Operating and Capital Improvement Budget on Tuesday, December 8, 2026 at 6:00 PM in Council Chambers.</p><p>Key investments include $14.2M for water main replacement, $3.8M for ADA sidewalk curb ramps, and expanded public library weekend hours.</p>',
    'Finance Department',
    '2026-11-20T14:30:00Z'
  );
  insertNews.run(
    'municipal-fiber-broadband-expansion',
    'Open-Access Municipal Fiber Reaches Eastside Neighborhoods',
    'Infrastructure',
    'Phase 3 conduit installation is complete, bringing symmetrical 1 Gbps open-access fiber service to 4,800 additional households.',
    '<p>Public Works crews completed fiber splicing across Eastside corridors two weeks ahead of schedule. Residents can verify address eligibility and compare participating ISPs via the Resource Directory.</p>',
    'Public Works',
    '2026-11-12T10:00:00Z'
  );

  // 7. Public Meetings, Agenda Items & Public Comments (govMeetings / Legistar)
  const insertMeeting = db.prepare(`
    INSERT INTO meetings (body_name, title, meeting_date, start_time, location, video_url, packet_summary, minutes_html, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const m1 = insertMeeting.run(
    'City Council',
    'City Council Regular Session — December 2026',
    '2026-12-08',
    '18:00',
    'City Hall Council Chambers, 100 Civic Plaza (and Live Stream)',
    'https://video.civicfalls.gov/watch/council-2026-12-08',
    'FY2027 Budget Public Hearing, Water Main Replacement RFP Authorization, and Open-Data Transparency Ordinance.',
    '',
    'scheduled'
  ).lastInsertRowid;

  const m2 = insertMeeting.run(
    'City Council',
    'City Council Regular Session — November 2026',
    '2026-11-10',
    '18:00',
    'City Hall Council Chambers, 100 Civic Plaza',
    'https://video.civicfalls.gov/watch/council-2026-11-10',
    'Adoption of Open-Source Digital Services Policy, Award of LED Streetlight Contract, and Park Master Plan Update.',
    '<h2>Approved Minutes — November 10, 2026</h2><p>Mayor Sarah Jenkins called the meeting to order at 6:00 PM with all five council members present. Following public comment, Council unanimously adopted Resolution 2026-44 migrating municipal web operations to open-source infrastructure and awarded RFP-2026-008 for citywide LED streetlight upgrades. Meeting adjourned at 7:42 PM.</p>',
    'completed'
  ).lastInsertRowid;

  const m3 = insertMeeting.run(
    'Planning & Zoning Commission',
    'Planning Commission Monthly Public Hearing',
    '2026-12-15',
    '17:30',
    'City Hall Room 204',
    '',
    'Mixed-Use Transit Corridor Zoning Amendment (Z-2026-11) and Riverfront Trail Extension Site Plan.',
    '',
    'scheduled'
  ).lastInsertRowid;

  const insertAgenda = db.prepare(`
    INSERT INTO agenda_items (meeting_id, item_number, title, category, presenter, description, recommendation, vote_ayes, vote_nays, vote_abstains, outcome, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const a1 = insertAgenda.run(m1, '1.1', 'Call to Order & Roll Call', 'Procedural', 'Mayor Sarah Jenkins', 'Invocation, Pledge of Allegiance, and establishment of quorum.', 'Informational', 0, 0, 0, 'Informational', 1).lastInsertRowid;
  const a2 = insertAgenda.run(m1, '2.1', 'Public Hearing: FY2027 Proposed Operating & Capital Budget', 'Public Hearing', 'Finance Director Hannah Brooks', 'Presentation of the $78.4M proposed municipal budget and receipt of citizen testimony.', 'Approve Ordinance 2026-18 on first reading', 0, 0, 0, 'Pending', 2).lastInsertRowid;
  insertAgenda.run(m1, '3.1', 'Resolution 2026-49: Authorize Water Main Replacement RFP-2026-014', 'Regular Business', 'Public Works Director David Ortiz', 'Authorize solicitation of sealed bids for 3.2 miles of ductile iron water main replacement along Oak & River streets.', 'Adopt Resolution 2026-49', 0, 0, 0, 'Pending', 3);
  insertAgenda.run(m1, '3.2', 'Ordinance 2026-19: Municipal Open Data & Zero Vendor Lock-In Mandate', 'Regular Business', 'CIO Elena Vance', 'Requires all future city software procurements to provide machine-readable open export formats and WCAG 2.2 AA compliance.', 'Adopt Ordinance 2026-19', 0, 0, 0, 'Pending', 4);

  insertAgenda.run(m2, '1.1', 'Resolution 2026-44: Adopt Open-Source Civic CMS Architecture', 'Regular Business', 'CIO Elena Vance', 'Transition away from proprietary SaaS CMS contract to CivicPulse deployed on municipal cloud infrastructure.', 'Adopt Resolution 2026-44', 5, 0, 0, 'Passed', 1);
  insertAgenda.run(m2, '1.2', 'Award Bid RFP-2026-008: Citywide LED Streetlight Conversion', 'Consent Calendar', 'David Ortiz', 'Award $412,000 contract to Midwest Civic Lighting LLC for 1,850 dark-sky compliant LED fixtures.', 'Approve Contract Award', 4, 1, 0, 'Passed', 2);
  insertAgenda.run(m2, '2.1', 'Riverfront Amphitheater Shade Structure Grant Acceptance', 'Regular Business', 'Parks Director Marcus Reid', 'Accept $180,000 state recreation matching grant.', 'Accept Grant Funds', 5, 0, 0, 'Passed', 3);

  insertAgenda.run(m3, '1.1', 'Zoning Text Amendment Z-2026-11: Transit-Oriented ADUs', 'Public Hearing', 'Senior Planner Maya Lin', 'Permit detached accessory dwelling units within 0.5 miles of municipal bus rapid transit stations.', 'Recommend approval to City Council', 0, 0, 0, 'Pending', 1);

  const insertComment = db.prepare(`
    INSERT INTO public_comments (meeting_id, agenda_item_id, citizen_name, citizen_email, position, comment_text)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertComment.run(m1, a2, 'Jordan Alvarez', 'jordan.a@example.com', 'Support', 'Strongly support expanding library Sunday hours and funding the ADA curb ramp backlog in FY2027.');
  insertComment.run(m1, a1, 'Patricia Nguyen', 'pnguyen@example.com', 'Support', 'Thank you for publishing HTML agendas instead of unreadable scanned PDFs!');

  // 8. Calendar Events (GovWeb Calendar)
  const insertEvent = db.prepare(`
    INSERT INTO calendar_events (title, category, event_date, start_time, end_time, location, description, contact_email, all_day)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertEvent.run('City Council FY2027 Budget Public Hearing', 'Public Meetings', '2026-12-08', '18:00', '20:30', 'City Hall Council Chambers', 'Open public hearing for citizen comment on the FY2027 municipal budget.', 'clerk@civicfalls.gov', 0);
  insertEvent.run('Winter Farmers Market & Craft Fair', 'Community', '2026-12-05', '09:00', '13:00', 'Riverfront Pavilion, 450 Water St', 'Local produce, hot cider, and municipal sustainability booth.', 'parks@civicfalls.gov', 0);
  insertEvent.run('Electronics & Hazardous Waste Recycling Drop-Off', 'Public Works', '2026-12-12', '08:00', '14:00', 'Public Works Yard, 900 Industrial Way', 'Free drop-off for Civic Falls residents with proof of address.', 'pw@civicfalls.gov', 0);
  insertEvent.run('Open-Data & Civic Tech Community Workshop', 'Community', '2026-12-16', '17:30', '19:00', 'Central Public Library, Community Room B', 'Learn how to query the City REST API, GIS datasets, and budget CSV files.', 'it@civicfalls.gov', 0);

  // 9. Bids & RFPs (GovWeb Bids)
  const insertBid = db.prepare(`
    INSERT INTO bids (bid_number, title, department, category, estimated_value, description, open_date, close_date, status, awarded_vendor)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertBid.run('RFP-2026-014', 'Oak & River Street Water Main Replacement (3.2 Miles)', 'Public Works', 'Infrastructure', '$2,450,000', 'Sealed proposals for excavation, 12-inch ductile iron water main installation, service lateral reconnections, and ADA curb ramp restoration.', '2026-11-15', '2026-12-22', 'open', '');
  insertBid.run('RFP-2026-019', 'Cloud GIS & Parcel Mapping Modernization Services', 'Information Technology', 'Technology', '$145,000', 'Migration of legacy desktop GIS layers to open-standard GeoJSON/PostGIS cloud pipelines with public map tiles.', '2026-11-20', '2027-01-10', 'open', '');
  insertBid.run('RFP-2026-008', 'Citywide Dark-Sky LED Streetlight Conversion', 'Public Works', 'Energy & Facilities', '$412,000', 'Supply and installation of 1,850 networked high-efficiency LED cobra-head street fixtures.', '2026-09-01', '2026-10-15', 'awarded', 'Midwest Civic Lighting LLC');

  // 10. Municipal Jobs (GovWeb Jobs)
  const insertJob = db.prepare(`
    INSERT INTO jobs (job_code, title, department, employment_type, salary_range, location, description, requirements, close_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertJob.run('JOB-2026-041', 'Civil Engineer II — Stormwater & Streets', 'Public Works', 'Full-Time', '$84,500 – $106,000 / yr', 'City Hall Annex', 'Design and manage municipal street reconstruction, green stormwater infrastructure, and ADA pedestrian improvements.', 'B.S. in Civil Engineering, EIT or PE license, 3+ years municipal infrastructure design.', '2026-12-30', 'open');
  insertJob.run('JOB-2026-044', 'Cloud & Open-Source Platform Engineer', 'Information Technology', 'Full-Time', '$92,000 – $118,000 / yr', 'City Hall (Hybrid)', 'Maintain Civic Falls GCP Cloud Run services, Microsoft 365/SharePoint integrations, CivicPulse CMS, and automated WCAG testing.', 'Experience with Linux/Containers, Node.js or Python, GCP or Azure/Graph APIs, and web accessibility.', '2027-01-15', 'open');
  insertJob.run('JOB-2026-045', 'Water Treatment Plant Operator II', 'Public Works', 'Full-Time', '$64,000 – $79,000 / yr', 'Riverbend Water Facility', 'Operate and monitor municipal drinking water filtration, SCADA telemetry, and EPA water quality compliance sampling.', 'State Class II Water Operator Certification or ability to obtain within 12 months.', '2026-12-20', 'open');
  insertJob.run('JOB-2026-047', 'Youth Services Librarian', 'Public Library', 'Part-Time (28 hrs/wk)', '$28.50 – $34.00 / hr', 'Central Public Library', 'Lead STEM makerspace workshops, early literacy storytimes, and accessible teen media collections.', 'MLS/MLIS preferred; passion for community programming.', '2026-12-18', 'open');

  // 11. Facilities & Parks (GovWeb Facilities)
  const insertFacility = db.prepare(`
    INSERT INTO facilities (name, facility_type, address, hours, phone, amenities, ada_features, reservable, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertFacility.run('Civic Falls City Hall', 'Municipal Building', '100 Civic Plaza, Civic Falls, ST 54321', 'Mon–Fri 8:00 AM – 5:00 PM', '(555) 234-5600', 'Council Chambers, Utility Billing Counter, Permit Center, Free Public Wi-Fi', 'Step-free north & south entrances, elevator to all floors, assistive listening loop in Chambers, Braille signage', 0, 'Main municipal headquarters housing City Administration, Clerk, Finance, and Council Chambers.');
  insertFacility.run('Riverfront Park & Amphitheater', 'Park & Pavilion', '450 Water Street, Civic Falls, ST 54321', 'Daily 6:00 AM – 10:00 PM', '(555) 234-5670', 'Covered Pavilion (120 seats), Kayak Launch, Splash Pad, 4-mile River Trail, Restrooms', 'Paved 8-ft ADA riverwalk, accessible kayak transfer bench, accessible picnic tables and restrooms', 1, 'Premier 38-acre waterfront park available for community concerts, picnics, and civic gatherings.');
  insertFacility.run('Central Public Library', 'Library', '220 Oak Avenue, Civic Falls, ST 54321', 'Mon–Sat 9:00 AM – 8:00 PM, Sun 1:00 PM – 5:00 PM', '(555) 234-5680', 'Study Rooms, 3D Printing Lab, Public Computers, Digital Archive, Community Room B', 'Automatic doors, height-adjustable accessible workstations, screen-reader software (NVDA), large-print collection', 1, 'Modern civic library offering free study rooms, meeting space reservations, and open civic tech workshops.');
  insertFacility.run('Civic Community Recreation Center', 'Recreation Center', '710 Maple Boulevard, Civic Falls, ST 54321', 'Daily 5:30 AM – 9:30 PM', '(555) 234-5675', 'Indoor Lap Pool, Gymnasium, Fitness Studio, Senior Lounge, Multipurpose Banquet Hall', 'Zero-entry pool ramp, hydraulic pool lift, accessible family locker rooms', 1, 'Year-round wellness, aquatics, youth athletics, and community event center.');

  // 12. Staff & Elected Officials Directory (GovWeb Staff Directory)
  const insertStaff = db.prepare(`
    INSERT INTO staff_directory (full_name, title, department, email, phone, office_location, is_elected, bio, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertStaff.run('Sarah Jenkins', 'Mayor', 'City Council', 'mayor@civicfalls.gov', '(555) 234-5601', 'City Hall Suite 300', 1, 'Elected Mayor of Civic Falls focusing on infrastructure resilience, open government, and attainable housing.', 1);
  insertStaff.run('Robert Chen', 'City Manager', 'Administration', 'manager@civicfalls.gov', '(555) 234-5602', 'City Hall Suite 305', 0, 'Chief administrative officer overseeing municipal departments and capital budget execution.', 2);
  insertStaff.run('Marcus Holloway', 'City Clerk & FOIA Officer', 'City Clerk', 'clerk@civicfalls.gov', '(555) 234-5610', 'City Hall Suite 110', 0, 'Custodian of municipal records, Council agendas, elections liaison, and public records compliance.', 3);
  insertStaff.run('Elena Vance', 'Chief Information Officer', 'Information Technology', 'cio@civicfalls.gov', '(555) 234-5615', 'City Hall Suite 220', 0, 'Leads open-source digital services, cloud infrastructure (GCP/M365), cybersecurity, and WCAG accessibility.', 4);
  insertStaff.run('David Ortiz', 'Director of Public Works', 'Public Works', 'dortiz@civicfalls.gov', '(555) 234-5620', 'Public Works Annex', 0, 'Oversees streets, water/sewer utilities, stormwater engineering, fleet, and 311 field dispatch.', 5);
  insertStaff.run('Hannah Brooks', 'Finance Director', 'Finance', 'hbrooks@civicfalls.gov', '(555) 234-5630', 'City Hall Suite 200', 0, 'Manages municipal budget, procurement bids/RFPs, treasury, and annual comprehensive financial reports.', 6);
  insertStaff.run('Marcus Reid', 'Parks & Recreation Director', 'Parks & Recreation', 'mreid@civicfalls.gov', '(555) 234-5670', 'Recreation Center', 0, 'Directs 19 public parks, greenway trails, aquatics, and community recreation programming.', 7);

  // 13. Resource Directory & Document Center (GovWeb Resource Directory)
  const insertRes = db.prepare(`
    INSERT INTO resources (title, category, department, resource_type, description, url_or_path, html_accessible_summary, tags)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertRes.run('Civic Falls Municipal Code & Zoning Ordinance', 'Ordinances & Codes', 'City Clerk', 'HTML / Reference', 'Complete codified municipal ordinances, land use tables, and sign regulations.', '#page/building-permits', 'Updated through Ordinance 2026-17. Includes Residential, Mixed-Use, and Industrial zoning setbacks.', 'zoning,code,ordinances');
  insertRes.run('FY2027 Proposed Budget Open Dataset (JSON/CSV)', 'Finance & Open Data', 'Finance', 'Open Data', 'Machine-readable line-item municipal revenue and expenditure dataset for full public transparency.', '/api/v1/export/json', 'Total proposed budget: $78.4M ($52.1M General Fund, $16.8M Enterprise Utilities, $9.5M Capital).', 'budget,finance,open-data');
  insertRes.run('2026 Water Quality Consumer Confidence Report', 'Utilities & Environment', 'Public Works', 'Accessible Report', 'Annual EPA drinking water testing results confirming 100% compliance with federal safety standards.', '#page/water-and-utilities', 'Zero MCL violations across 412 distribution samples. Average hardness: 118 mg/L.', 'water,epa,utilities');
  insertRes.run('ADA Self-Evaluation & Digital Accessibility Plan', 'Accessibility & Civil Rights', 'Information Technology', 'Policy Document', 'Citywide Title II ADA infrastructure transition schedule and WCAG 2.2 AA web audit standard.', '#page/accessibility-compliance', 'Covers curb ramps, municipal facilities, and automated WCAG compliance testing.', 'ada,wcag,section-508');
  insertRes.run('CivicPulse API & SharePoint/GCP Integration Guide', 'Open Data & IT', 'Information Technology', 'Developer Docs', 'Live OpenAPI 3.1 schema for civic integrations, RSS feeds, iCal feeds, and zero-lock-in cloud exports.', '/api/v1/openapi.json', 'Public read endpoints require no API key; full JSON/CSV/Static HTML export available.', 'api,openapi,gcp,sharepoint');

  // 14. Dynamic Forms (GovWeb Forms / OpenForms)
  const insertForm = db.prepare(`
    INSERT INTO forms (slug, title, department, description, fields_json, active)
    VALUES (?, ?, ?, ?, ?, 1)
  `);
  const f1 = insertForm.run(
    'park-pavilion-reservation',
    'Park Pavilion & Facility Reservation Request',
    'Parks & Recreation',
    'Request a reservation for Riverfront Pavilion, Library Community Room, or Rec Center Banquet Hall.',
    JSON.stringify([
      { name: 'facility', label: 'Facility Requested', type: 'select', required: true, options: ['Riverfront Park Pavilion', 'Central Library Community Room B', 'Civic Rec Center Banquet Hall'] },
      { name: 'event_date', label: 'Requested Date', type: 'date', required: true },
      { name: 'attendees', label: 'Estimated Attendees', type: 'text', required: true, hint: 'Enter approximate headcount (e.g., 45).' },
      { name: 'event_purpose', label: 'Event Description', type: 'textarea', required: true },
      { name: 'ada_accommodations', label: 'Accessibility / Setup Requests', type: 'textarea', required: false }
    ])
  ).lastInsertRowid;

  insertForm.run(
    'board-commission-application',
    'Board & Commission Volunteer Application',
    'City Clerk',
    'Apply to serve on a Civic Falls advisory board (Planning Commission, Parks Board, Library Board, or Tech Committee).',
    JSON.stringify([
      { name: 'board_name', label: 'Preferred Board or Commission', type: 'select', required: true, options: ['Planning & Zoning Commission', 'Parks & Trails Advisory Board', 'Open Technology & Accessibility Committee', 'Public Library Board'] },
      { name: 'residence_address', label: 'Civic Falls Street Address', type: 'address', required: true },
      { name: 'qualifications', label: 'Relevant Community Experience', type: 'textarea', required: true }
    ])
  );

  insertForm.run(
    'building-permit-intake',
    'Express Residential Permit Intake (Solar / Mechanical / Roof)',
    'Community Development',
    'Fast-track online application for standard residential solar, water heater, HVAC, or reroofing permits.',
    JSON.stringify([
      { name: 'permit_type', label: 'Permit Type', type: 'select', required: true, options: ['Rooftop Solar PV', 'HVAC / Mechanical', 'Water Heater / Plumbing', 'Residential Reroof'] },
      { name: 'property_address', label: 'Property Street Address', type: 'address', required: true },
      { name: 'contractor_license', label: 'Contractor Name & License # (or Homeowner)', type: 'text', required: true },
      { name: 'project_scope', label: 'Scope of Work', type: 'textarea', required: true }
    ])
  );

  db.prepare(`
    INSERT INTO form_submissions (form_id, reference_code, submitter_name, submitter_email, data_json, status)
    VALUES (?, 'FRM-2026-0001', 'Amina Hassan', 'amina.h@example.com', ?, 'in_review')
  `).run(f1, JSON.stringify({ facility: 'Riverfront Park Pavilion', event_date: '2026-12-19', attendees: '60', event_purpose: 'Neighborhood Winter Solstice Potluck' }));

  // 15. 311 Service Requests (govService)
  const insertSR = db.prepare(`
    INSERT INTO service_requests (ticket_code, category, title, description, location_address, department, priority, status, reporter_name, reporter_email, staff_notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertSR.run('SR-2026-0001', 'Streets & Potholes', 'Deep pothole near school crosswalk', 'Large pothole in northbound right lane causing vehicles to swerve near Lincoln Elementary.', '412 Elm Street', 'Public Works', 'high', 'resolved', 'Daniel Brooks', 'dbrooks@example.com', 'Cold-patch crew completed permanent asphalt repair on Nov 21.');
  insertSR.run('SR-2026-0002', 'Streetlights & Signals', 'Flickering LED streetlight at intersection', 'Pole #408 flickers continuously after sunset.', 'Corner of 3rd Ave & Oak St', 'Public Works', 'normal', 'in_progress', 'Mei Ling', 'mling@example.com', 'Work order #WO-883 dispatched to electrical contractor; driver module scheduled for replacement.');
  insertSR.run('SR-2026-0003', 'Parks & Trails', 'Downed tree limb blocking Riverwalk', 'Storm blew a 6-inch branch across the paved greenway north of the footbridge.', 'Riverfront Trail Mile 1.4', 'Parks & Recreation', 'high', 'assigned', 'Carlos Mendez', 'cmendez@example.com', 'Assigned to Forestry crew for morning clearance.');
  insertSR.run('SR-2026-0004', 'Sanitation & Recycling', 'Missed recycling pickup on Pine Ct', 'Blue recycling carts on the north side of Pine Ct were not emptied on Tuesday route.', '108 Pine Court', 'Public Works', 'normal', 'submitted', 'Taylor Kim', 'tkim@example.com', '');

  // 16. FOIA / Public Records Requests
  const insertFoia = db.prepare(`
    INSERT INTO foia_requests (tracking_code, requester_name, requester_email, department, subject, details, due_date, status, response_notes, is_public_release)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertFoia.run('FOIA-2026-0001', 'Civic Watchdog News', 'records@civicwatchdog.org', 'Information Technology', 'Legacy Proprietary CMS Contracts (2021–2026)', 'Copies of annual invoices and contract renewal terms for the retired proprietary government website vendor.', '2026-11-18', 'fulfilled', 'Released 42 pages of vendor invoices and SLA schedules showing $290,000 total 5-year spend. Published to Open Data archive.', 1);
  insertFoia.run('FOIA-2026-0002', 'Midwest Infrastructure Alliance', 'analyst@mia-research.org', 'Public Works', 'Oak Street Water Main Break Logs (2024–2026)', 'GIS locations and repair dates for water main breaks along Oak Street corridor.', '2026-12-03', 'gathering', 'Public Works GIS analyst exporting CSV log for Clerk review.', 0);
  insertFoia.run('FOIA-2026-0003', 'Samira Haddad', 'shaddad@example.com', 'City Clerk', 'Planning Commission Attendance Roster 2026', 'Summary of meeting attendance and roll-call votes for 2026 hearings.', '2026-12-04', 'received', '', 0);

  // 17. govDelivery / GovWeb "Looped In" Topics, Subscribers & Broadcasts
  const insertTopic = db.prepare('INSERT INTO subscription_topics (slug, name, category, description) VALUES (?, ?, ?, ?)');
  insertTopic.run('emergency-alerts', 'Emergency & Weather Alerts', 'Public Safety', 'Immediate SMS and email notifications for snow routes, water advisories, and emergencies.');
  insertTopic.run('council-agendas', 'City Council Agendas & Minutes', 'Governance', 'Published agendas, legislative packets, and approved meeting minutes.');
  insertTopic.run('city-news', 'Official News Releases', 'Communications', 'Press releases, municipal announcements, and budget milestones.');
  insertTopic.run('bids-rfps', 'Procurement Bids & RFPs', 'Business', 'New municipal solicitations, addenda, and contract awards.');
  insertTopic.run('job-openings', 'Municipal Job Openings', 'Careers', 'Alerts when new full-time and part-time city positions open.');
  insertTopic.run('community-events', 'Parks & Community Calendar', 'Community', 'Farmers markets, library workshops, and seasonal park events.');

  const insertSub = db.prepare('INSERT INTO subscribers (email, phone, channel, topics_json, unsubscribe_token) VALUES (?, ?, ?, ?, ?)');
  insertSub.run('jordan.a@example.com', '+15553011001', 'both', JSON.stringify(['emergency-alerts', 'council-agendas', 'city-news']), crypto.randomBytes(12).toString('hex'));
  insertSub.run('amina.h@example.com', null, 'email', JSON.stringify(['city-news', 'community-events']), crypto.randomBytes(12).toString('hex'));
  insertSub.run('vendor@acme-civil.com', null, 'email', JSON.stringify(['bids-rfps']), crypto.randomBytes(12).toString('hex'));
  insertSub.run('mling@example.com', '+15553011004', 'both', JSON.stringify(['emergency-alerts', 'job-openings']), crypto.randomBytes(12).toString('hex'));
  insertSub.run('records@civicwatchdog.org', null, 'email', JSON.stringify(['council-agendas', 'city-news', 'bids-rfps']), crypto.randomBytes(12).toString('hex'));

  const insertBroadcast = db.prepare(`
    INSERT INTO broadcasts (topic_slug, subject, body, channel, recipient_count, delivery_provider, status, sent_by)
    VALUES (?, ?, ?, ?, ?, ?, 'sent', ?)
  `);
  insertBroadcast.run('city-news', 'Civic Falls Launches Open-Source Citizen Portal', 'Explore our new WCAG 2.2 AA accessible website with instant 311 tracking, HTML agendas, and open data APIs.', 'email', 3, 'local-outbox (SMTP/GCP Pub/Sub ready)', 'Priya Patel');
  insertBroadcast.run('emergency-alerts', 'Winter Snow Route Advisory Begins Dec 1', 'Please move vehicles off designated Snow Routes starting Dec 1 at 11:00 PM.', 'both', 2, 'local-outbox (Twilio/SMTP ready)', 'Elena Vance');
  insertBroadcast.run('bids-rfps', 'New Solicitation Posted: RFP-2026-014 Water Main Replacement', 'Sealed bids due December 22, 2026. Download specifications online at Civic Falls Bids Portal.', 'email', 2, 'local-outbox', 'Hannah Brooks');

  // 18. Initial Audit Log entries
  const insertAudit = db.prepare('INSERT INTO audit_log (actor, role, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)');
  insertAudit.run('Elena Vance', 'admin', 'SYSTEM_SEED', 'platform', 'v1.0.0', 'Initialized CivicPulse municipal portal with full GovWeb + Granicus feature parity.');
  insertAudit.run('Priya Patel', 'editor', 'SUBMIT_REVIEW', 'page', 'downtown-streetscape-draft', 'Submitted Downtown Streetscape Phase II page for editorial & WCAG review.');
  insertAudit.run('Marcus Holloway', 'clerk', 'FULFILL_FOIA', 'foia_request', 'FOIA-2026-0001', 'Published legacy proprietary CMS contract archive to public records.');

  return { seeded: true };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('seed.mjs')) {
  const force = process.argv.includes('--force');
  const db = getDb();
  const res = seedDatabase(db, { force });
  console.log('Seed result:', res);
  closeDb();
}

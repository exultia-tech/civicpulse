/**
 * Seeds Resident / Member CRM Accounts, Household Members, Classes/Programs/Events,
 * Sample Registrations, and Facility Bookings without disturbing existing CMS or Granicus archive data.
 */

import { getDb, closeDb } from './schema.mjs';
import { hashPassword } from '../lib/auth.mjs';

export function seedCrmAndPrograms(db = getDb(), { force = false } = {}) {
  const existingPrograms = db.prepare('SELECT COUNT(*) AS c FROM programs').get().c;
  const existingMembers = db.prepare('SELECT COUNT(*) AS c FROM members').get().c;
  if (existingPrograms > 0 && existingMembers > 0 && !force) {
    return { seeded: false, reason: 'crm-already-populated' };
  }

  // Ensure default universal org_preset setting exists
  const hasPreset = db.prepare("SELECT value FROM site_settings WHERE key = 'org_preset'").get();
  if (!hasPreset) {
    db.prepare("INSERT INTO site_settings (key, value) VALUES ('org_preset', 'city')").run();
  }

  if (force) {
    db.exec('DELETE FROM facility_bookings;');
    db.exec('DELETE FROM registrations;');
    db.exec('DELETE FROM household_members;');
    db.exec('DELETE FROM member_sessions;');
    db.exec('DELETE FROM programs;');
    db.exec('DELETE FROM members;');
  }

  // 1. Seed Demo Resident / Member / Homeowner CRM Profiles
  const insMember = db.prepare(`
    INSERT OR IGNORE INTO members (email, password_hash, full_name, phone, street_address, city, postal_code, unit_or_lot, is_verified_resident, membership_tier, dues_status, tags, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insMember.run(
    'resident@civicfalls.demo', hashPassword('CivicResident2026!'), 'Jordan Morales', '(555) 234-0142',
    '210 Maple Avenue', 'Civic Falls', '54321', 'Lot 14', 1, 'Verified Resident', 'current',
    'parks-active,youth-sports,arts,historic-district',
    'Active Civic Falls family enrolled in Parks & Recreation youth leagues and Community Art Center.'
  );
  insMember.run(
    'visitor@oakvalley.demo', hashPassword('Neighbor2026!'), 'Taylor Vance', '(555) 234-0198',
    '420 Oak Valley Road', 'Oak Valley', '54399', '', 0, 'Non-Resident Guest', 'exempt',
    'arts,tours',
    'Neighboring county visitor participating in Cultural Arts and Historic Tours.'
  );
  insMember.run(
    'homeowner@oakridge-hoa.demo', hashPassword('Homeowner2026!'), 'Dana Brooks', '(555) 234-0177',
    '112 Oakridge Court', 'Civic Falls', '54321', 'Unit 4B', 1, 'Homeowner / Member', 'current',
    'hoa-member,pool-pass,pickleball,volunteer',
    'Verified HOA homeowner and community volunteer.'
  );

  const jordan = db.prepare("SELECT id FROM members WHERE email = 'resident@civicfalls.demo'").get();
  const taylor = db.prepare("SELECT id FROM members WHERE email = 'visitor@oakvalley.demo'").get();
  const dana = db.prepare("SELECT id FROM members WHERE email = 'homeowner@oakridge-hoa.demo'").get();

  // 2. Seed Household Members (Dependents / Family)
  let leoId = null;
  let sofiaId = null;
  if (jordan) {
    const existingHh = db.prepare('SELECT COUNT(*) AS c FROM household_members WHERE member_id = ?').get(jordan.id).c;
    if (existingHh === 0) {
      const insHh = db.prepare('INSERT INTO household_members (member_id, full_name, relationship, birth_year, notes) VALUES (?, ?, ?, ?, ?)');
      insHh.run(jordan.id, 'Maya Morales', 'Spouse/Partner', 1988, 'Emergency contact');
      leoId = Number(insHh.run(jordan.id, 'Leo Morales', 'Child/Dependent', 2017, 'Youth soccer & swim — no allergies').lastInsertRowid);
      sofiaId = Number(insHh.run(jordan.id, 'Sofia Morales', 'Child/Dependent', 2020, 'Youth pottery & swim — mild peanut allergy').lastInsertRowid);
    }
  }

  // 3. Seed Programs, Classes, Tours & Community Events (CivicRec / ActiveNet / Eventbrite replacement)
  const programs = [
    {
      code: 'ART-2026-101',
      title: 'Wheel-Throwing & Ceramic Pottery Studio (6 Weeks)',
      category: 'Arts & Culture',
      department: 'Parks, Recreation & Cultural Affairs',
      facility_name: 'Community Art Center',
      instructor: 'Claire Bennett, MFA',
      schedule_text: 'Tuesdays, 6:30 PM – 8:30 PM (Jan 12 – Feb 16, 2027)',
      start_date: '2027-01-12',
      end_date: '2027-02-16',
      age_group: 'Adults 16+',
      capacity: 12,
      resident_fee_cents: 13500,
      nonresident_fee_cents: 20250,
      description: 'Hands-on pottery studio covering wheel centering, trimming, glazing, and kiln firing. Clay and studio tools included.'
    },
    {
      code: 'REC-2026-204',
      title: 'Youth Soccer Spring Development League',
      category: 'Youth Sports',
      department: 'Parks, Recreation & Cultural Affairs',
      facility_name: 'Riverfront Park',
      instructor: 'Community Athletics Staff',
      schedule_text: 'Saturdays, 9:00 AM – 11:30 AM (Mar 6 – May 1, 2027)',
      start_date: '2027-03-06',
      end_date: '2027-05-01',
      age_group: 'Youth Ages 6–12',
      capacity: 24,
      resident_fee_cents: 9500,
      nonresident_fee_cents: 14250,
      description: 'Recreational co-ed youth soccer emphasizing teamwork, footwork fundamentals, and weekend games at Riverfront Park.'
    },
    {
      code: 'AQU-2026-405',
      title: 'Youth Learn-to-Swim Level 2 (Small Group)',
      category: 'Aquatics & Fitness',
      department: 'Parks, Recreation & Cultural Affairs',
      facility_name: 'Civic Falls Aquatic Center',
      instructor: 'Coach Marcus Delgado (Red Cross WSI)',
      schedule_text: 'Mon/Wed, 4:30 PM – 5:15 PM (Jan 18 – Feb 10, 2027)',
      start_date: '2027-01-18',
      end_date: '2027-02-10',
      age_group: 'Youth Ages 5–9',
      capacity: 2,
      resident_fee_cents: 7000,
      nonresident_fee_cents: 10500,
      description: 'Small-group water safety and stroke progression. Demonstrates automatic waitlist overflow once capacity fills.'
    },
    {
      code: 'HIS-2026-301',
      title: 'Guided Architectural & Formal Garden Tour',
      category: 'Historic Tours',
      department: 'Parks, Recreation & Cultural Affairs',
      facility_name: 'Heritage Manor',
      instructor: 'Historic Preservation Docents',
      schedule_text: 'Saturday, Dec 12, 2026 · 1:00 PM – 2:30 PM',
      start_date: '2026-12-12',
      end_date: '2026-12-12',
      age_group: 'All Ages',
      capacity: 20,
      resident_fee_cents: 1200,
      nonresident_fee_cents: 1800,
      description: 'Explore historic Heritage Manor and its preserved 19th-century formal gardens with volunteer docents.'
    },
    {
      code: 'HIS-2026-302',
      title: 'Founders Hall Winter Heritage Candlelight Walk',
      category: 'Historic Tours',
      department: 'Parks, Recreation & Cultural Affairs',
      facility_name: 'Founders Hall',
      instructor: 'Municipal Historic Preservation Society',
      schedule_text: 'Friday, Dec 18, 2026 · 6:00 PM – 8:00 PM',
      start_date: '2026-12-18',
      end_date: '2026-12-18',
      age_group: 'All Ages',
      capacity: 30,
      resident_fee_cents: 1500,
      nonresident_fee_cents: 2200,
      description: 'Evening guided historical walk through Founders Hall with warm cider and preservation Q&A.'
    },
    {
      code: 'FIT-2026-502',
      title: 'Community Pickleball Ladder League (Co-Ed)',
      category: 'Aquatics & Fitness',
      department: 'Parks, Recreation & Cultural Affairs',
      facility_name: 'Civic Falls Recreation Center',
      instructor: 'Community Athletics Coordinators',
      schedule_text: 'Thursdays, 6:00 PM – 8:00 PM (Jan 7 – Feb 25, 2027)',
      start_date: '2027-01-07',
      end_date: '2027-02-25',
      age_group: 'Adults 18+',
      capacity: 16,
      resident_fee_cents: 4500,
      nonresident_fee_cents: 6800,
      description: '8-week organized recreational pickleball ladder for beginners and intermediate players. Paddles available on loan.'
    },
    {
      code: 'COM-2026-601',
      title: 'Riverfront Trail Cleanup & Volunteer Morning',
      category: 'Community Events',
      department: 'Environmental Public Works',
      facility_name: 'Riverfront Park',
      instructor: 'Keep Civic Falls Beautiful',
      schedule_text: 'Saturday, Dec 19, 2026 · 9:00 AM – 12:00 PM',
      start_date: '2026-12-19',
      end_date: '2026-12-19',
      age_group: 'All Ages (Under 14 w/ Adult)',
      capacity: 50,
      resident_fee_cents: 0,
      nonresident_fee_cents: 0,
      description: 'Free community riverwalk stewardship event. Gloves, bags, and refreshments provided.'
    },
    {
      code: 'GOV-2026-701',
      title: 'Citizens Academy: Local Budget, GIS & Open Data Workshop',
      category: 'Workshops',
      department: 'City Administration',
      facility_name: 'City Hall',
      instructor: 'Finance & GIS Divisions',
      schedule_text: 'Wednesday, Jan 20, 2027 · 6:00 PM – 7:30 PM',
      start_date: '2027-01-20',
      end_date: '2027-01-20',
      age_group: 'Adults & High School Students',
      capacity: 35,
      resident_fee_cents: 0,
      nonresident_fee_cents: 0,
      description: 'Learn how municipal budgets work, explore CivicPulse REST APIs, and inspect capital projects in the open archive.'
    }
  ];

  const insProg = db.prepare(`
    INSERT OR IGNORE INTO programs (code, title, category, department, facility_name, instructor, schedule_text, start_date, end_date, age_group, capacity, resident_fee_cents, nonresident_fee_cents, description, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
  `);
  for (const p of programs) {
    insProg.run(p.code, p.title, p.category, p.department, p.facility_name, p.instructor, p.schedule_text, p.start_date, p.end_date, p.age_group, p.capacity, p.resident_fee_cents, p.nonresident_fee_cents, p.description);
  }

  // 4. Seed Sample Registrations (demonstrating household enrollments, resident vs non-resident pricing, and full capacity waitlist!)
  const existingRegs = db.prepare('SELECT COUNT(*) AS c FROM registrations').get().c;
  if (existingRegs === 0 && jordan && taylor && dana) {
    const getProg = (code) => db.prepare('SELECT id, resident_fee_cents, nonresident_fee_cents FROM programs WHERE code = ?').get(code);
    const insReg = db.prepare(`
      INSERT INTO registrations (confirmation_code, program_id, member_id, household_member_id, participant_name, fee_cents, pricing_tier, payment_status, status, waiver_accepted)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    const soccer = getProg('REC-2026-204');
    const swim = getProg('AQU-2026-405');
    const pottery = getProg('ART-2026-101');
    const pickleball = getProg('FIT-2026-502');
    const cleanup = getProg('COM-2026-601');

    if (soccer) insReg.run('REG-2026-0001', soccer.id, jordan.id, leoId, 'Leo Morales', soccer.resident_fee_cents, 'resident', 'paid', 'confirmed');
    if (swim) {
      insReg.run('REG-2026-0002', swim.id, jordan.id, sofiaId, 'Sofia Morales', swim.resident_fee_cents, 'resident', 'paid', 'confirmed');
      insReg.run('REG-2026-0003', swim.id, dana.id, null, 'Dana Brooks (Guest Child)', swim.resident_fee_cents, 'resident', 'paid', 'confirmed');
    }
    if (pottery) insReg.run('REG-2026-0004', pottery.id, taylor.id, null, 'Taylor Vance', pottery.nonresident_fee_cents, 'nonresident', 'paid', 'confirmed');
    if (pickleball) insReg.run('REG-2026-0005', pickleball.id, dana.id, null, 'Dana Brooks', pickleball.resident_fee_cents, 'resident', 'paid', 'confirmed');
    if (cleanup) insReg.run('REG-2026-0006', cleanup.id, jordan.id, null, 'Jordan Morales', 0, 'free', 'free', 'confirmed');
  }

  // 5. Seed Sample Facility Booking
  const existingBkgs = db.prepare('SELECT COUNT(*) AS c FROM facility_bookings').get().c;
  if (existingBkgs === 0 && jordan) {
    const fac = db.prepare("SELECT id FROM facilities WHERE reservable = 1 ORDER BY id ASC LIMIT 1").get();
    if (fac) {
      db.prepare(`
        INSERT INTO facility_bookings (booking_code, facility_id, member_id, booking_date, time_slot, event_purpose, guest_count, fee_cents, status, staff_notes)
        VALUES ('BKG-2026-0001', ?, ?, '2027-01-24', 'Afternoon (1:00 PM – 5:00 PM)', 'Family Birthday Gathering', 40, 12500, 'confirmed', 'Approved by Recreation & Parks facility coordinator.')
      `).run(fac.id, jordan.id);
    }
  }

  return { seeded: true };
}

const isMain = import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('crm-seed.mjs');
if (isMain) {
  const db = getDb();
  const res = seedCrmAndPrograms(db, { force: process.argv.includes('--force') });
  console.log('CRM & Programs seed:', res);
  closeDb();
}

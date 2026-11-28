/**
 * Universal Organization Presets (Municipality / HOA & Condo / Nonprofit & Membership Org).
 * Dynamically adapts UI copy, navigation labels, quick actions, and active module visibility
 * while keeping the exact same clean open-source core underneath.
 */

export const ORG_PRESETS = {
  city: {
    id: 'city',
    name: 'Municipality / Local Government',
    shortLabel: 'City / Gov',
    bannerText: 'An official open-source municipal portal · Zero proprietary lock-in · WCAG 2.2 AA',
    heroEyebrow: 'CivicPulse · Civic Transparency, Resident CRM & Digital Services',
    quickHeading: 'How Can We Help You Today?',
    accountLabel: 'My Resident Account',
    residentBadge: 'Verified Resident',
    nonResidentBadge: 'Non-Resident',
    searchPlaceholder: 'Search classes, parks, council agendas, permits, bids, jobs, staff...',
    enabledModules: ['programs', 'meetings', 'services', 'forms', 'foia', 'facilities', 'bids', 'jobs', 'news', 'calendar', 'directory', 'resources', 'subscribe', 'pages'],
    labels: {
      programs: 'Classes, Camps & Events',
      programsSub: 'Register for parks, arts & tours',
      meetings: 'Agendas & Minutes',
      meetingsSub: 'Searchable archive, votes & comments',
      services: '311 Service Requests',
      servicesSub: 'Report potholes, lights, sanitation',
      forms: 'Online Forms & Permits',
      formsSub: 'Permits, rentals & boards',
      foia: 'Public Records (FOIA)',
      foiaSub: 'Submit & track statutory requests',
      facilities: 'Parks, Museums & Facilities',
      facilitiesSub: 'Book pavilions & civic venues',
      bids: 'Bids & RFPs',
      bidsSub: 'Open procurement portal',
      jobs: 'Municipal Careers',
      jobsSub: 'Open city job postings',
      news: 'News Releases',
      calendar: 'Community Calendar',
      directory: 'Mayor, Council & Staff',
      resources: 'Resources & Open Data',
      subscribe: 'Community Alerts / Looped In',
      subscribeSub: 'Email & SMS community alerts',
      pages: 'Department Guides'
    }
  },
  hoa: {
    id: 'hoa',
    name: 'HOA / Condo Association',
    shortLabel: 'HOA / Condo',
    bannerText: 'Open-source community association portal · Owned by homeowners, not your management company',
    heroEyebrow: 'CivicPulse HOA · Board Transparency, Homeowner CRM & Amenity Booking',
    quickHeading: 'Homeowner Self-Service Portal',
    accountLabel: 'My Homeowner Account',
    residentBadge: 'Verified Homeowner',
    nonResidentBadge: 'Guest / Tenant',
    searchPlaceholder: 'Search CC&Rs, board minutes, ARC forms, clubhouse, maintenance, socials...',
    enabledModules: ['programs', 'meetings', 'services', 'forms', 'foia', 'facilities', 'bids', 'news', 'calendar', 'directory', 'resources', 'subscribe', 'pages'],
    labels: {
      programs: 'Community Classes & Socials',
      programsSub: 'RSVP for pool socials, tennis & clubs',
      meetings: 'Board Meetings & Minutes',
      meetingsSub: 'Agendas, board votes & homeowner forum',
      services: 'Maintenance & Work Orders',
      servicesSub: 'Report gate, lighting, pool or common issues',
      forms: 'ARC & Amenity Forms',
      formsSub: 'Architectural review, pool passes & decals',
      foia: 'Records Inspection Requests',
      foiaSub: 'Statutory financial & contract records',
      facilities: 'Clubhouse, Pool & Amenities',
      facilitiesSub: 'Reserve clubhouse, courts & pavilions',
      bids: 'Vendor Quotes & Reserve RFPs',
      bidsSub: 'Roofing, landscaping & capital bids',
      jobs: 'Staff & Vendors',
      jobsSub: 'Association openings',
      news: 'Community Bulletins',
      calendar: 'Neighborhood Calendar',
      directory: 'Board of Directors & Management',
      resources: 'CC&Rs, Bylaws & Reserve Studies',
      subscribe: 'Community Alerts & Notices',
      subscribeSub: 'Gate, water & board email/SMS notices',
      pages: 'Community Guides'
    }
  },
  nonprofit: {
    id: 'nonprofit',
    name: 'Nonprofit / Membership Organization',
    shortLabel: 'Nonprofit / Org',
    bannerText: 'Open-source membership & community portal · Zero SaaS seat taxes · WCAG 2.2 AA',
    heroEyebrow: 'CivicPulse Nonprofit · Unified Member CRM, Workshops & Governance',
    quickHeading: 'Member & Supporter Hub',
    accountLabel: 'My Member Account',
    residentBadge: 'Active Member',
    nonResidentBadge: 'Community Guest',
    searchPlaceholder: 'Search workshops, events, board minutes, grants, venues, Form 990s...',
    enabledModules: ['programs', 'meetings', 'services', 'forms', 'foia', 'facilities', 'bids', 'jobs', 'news', 'calendar', 'directory', 'resources', 'subscribe', 'pages'],
    labels: {
      programs: 'Workshops, Classes & Events',
      programsSub: 'Register for trainings, galas & meetups',
      meetings: 'Board & Committee Governance',
      meetingsSub: 'Agendas, resolutions & meeting minutes',
      services: 'Member Help Desk',
      servicesSub: 'Submit support or chapter inquiries',
      forms: 'Volunteer & Grant Forms',
      formsSub: 'Apply to volunteer, speak or request grants',
      foia: 'Transparency & Form 990 Requests',
      foiaSub: 'Request audits & public filings',
      facilities: 'Venues & Community Spaces',
      facilitiesSub: 'Book meeting rooms & event halls',
      bids: 'Partner & Vendor RFPs',
      bidsSub: 'Open contracting opportunities',
      jobs: 'Careers & Fellowships',
      jobsSub: 'Join our mission team',
      news: 'Impact Stories & News',
      calendar: 'Events Calendar',
      directory: 'Board & Staff Directory',
      resources: 'Bylaws, Form 990s & Reports',
      subscribe: 'Newsletter & Impact Alerts',
      subscribeSub: 'Choose email & SMS topic updates',
      pages: 'Program & Mission Guides'
    }
  }
};

export function getPresetConfig(presetId = 'city', customModules = null) {
  const base = ORG_PRESETS[presetId] || ORG_PRESETS.city;
  return {
    ...base,
    enabledModules: Array.isArray(customModules) && customModules.length ? customModules : base.enabledModules
  };
}

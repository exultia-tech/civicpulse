/**
 * RFC 5545 iCalendar (.ics) generator for Civic Calendar Events and Public Meetings.
 */

function escapeIcs(text = '') {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function toIcsDateTime(dateStr, timeStr = '09:00') {
  const d = String(dateStr || '2026-12-01').replaceAll('-', '');
  const t = String(timeStr || '09:00').replaceAll(':', '').padEnd(6, '0').slice(0, 6);
  return `${d}T${t}`;
}

export function generateIcsFeed(events = [], calendarName = 'City of Civic Falls Calendar') {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CivicPulse//Civic Calendar 1.0//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcs(calendarName)}`
  ];

  for (const ev of events) {
    const uid = ev.uid || `event-${ev.id}@civicpulse.local`;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${escapeIcs(uid)}`);
    lines.push(`DTSTAMP:${nowStamp}`);
    if (ev.all_day) {
      lines.push(`DTSTART;VALUE=DATE:${String(ev.event_date).replaceAll('-', '')}`);
    } else {
      lines.push(`DTSTART:${toIcsDateTime(ev.event_date || ev.meeting_date, ev.start_time || '09:00')}`);
      lines.push(`DTEND:${toIcsDateTime(ev.event_date || ev.meeting_date, ev.end_time || '19:30')}`);
    }
    lines.push(`SUMMARY:${escapeIcs(ev.title)}`);
    if (ev.location) lines.push(`LOCATION:${escapeIcs(ev.location)}`);
    if (ev.description || ev.packet_summary) {
      lines.push(`DESCRIPTION:${escapeIcs(ev.description || ev.packet_summary)}`);
    }
    if (ev.category || ev.body_name) {
      lines.push(`CATEGORIES:${escapeIcs(ev.category || ev.body_name)}`);
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

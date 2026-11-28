/**
 * RSS 2.0 XML feed generator for News Releases, Alerts, Bids, and Public Meetings.
 */

function escapeXml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function generateRssFeed({ title, link, description, items = [] }) {
  const itemXml = items.map((item) => {
    const pubDate = item.pubDate ? new Date(item.pubDate).toUTCString() : new Date().toUTCString();
    return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="false">${escapeXml(item.guid || item.link)}</guid>
      <pubDate>${pubDate}</pubDate>
      ${item.category ? `<category>${escapeXml(item.category)}</category>` : ''}
      <description>${escapeXml(item.description || '')}</description>
    </item>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(title)}</title>
    <link>${escapeXml(link)}</link>
    <description>${escapeXml(description)}</description>
    <language>en-us</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <generator>CivicPulse Open Source CMS</generator>
${itemXml}
  </channel>
</rss>
`;
}

/**
 * Built-in WCAG 2.2 AA & Section 508 Automated Accessibility Scanner.
 * Replaces expensive third-party overlays (AudioEye / Monsido / Siteimprove) with genuine source-level auditing.
 */

const GENERIC_LINK_TEXTS = new Set([
  'click here', 'here', 'read more', 'more', 'learn more', 'link', 'this link', 'download', 'pdf'
]);

export function auditHtmlAccessibility(html = '', pageTitle = '') {
  const issues = [];
  let score = 100;

  const addIssue = (severity, wcag, message, remediation) => {
    const penalty = severity === 'error' ? 15 : severity === 'warning' ? 7 : 3;
    score = Math.max(0, score - penalty);
    issues.push({ severity, wcag, message, remediation });
  };

  if (!pageTitle || pageTitle.trim().length < 3) {
    addIssue('error', '2.4.2 Page Titled (A)', 'Page title is missing or too short.', 'Provide a clear, unique title describing the page topic.');
  }

  // 1. Check for inline H1 inside body content (page template already renders the single H1)
  const h1Matches = html.match(/<h1\b[^>]*>/gi) || [];
  if (h1Matches.length > 0) {
    addIssue(
      'warning',
      '1.3.1 Info & Relationships (A)',
      `Found ${h1Matches.length} <h1> element(s) inside page body content; the page shell already renders the primary <h1>.`,
      'Start body content sections at <h2> and nest sequentially (<h2> -> <h3> -> <h4>).'
    );
  }

  // 2. Check heading hierarchy (skipped levels)
  const headingTags = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)];
  let prevLevel = 1; // Page shell renders H1
  for (const m of headingTags) {
    const level = Number(m[1]);
    const text = m[2].replace(/<[^>]+>/g, '').trim();
    if (!text) {
      addIssue('error', '2.4.6 Headings and Labels (AA)', `Empty <h${level}> heading detected.`, 'Remove empty headings or add meaningful text.');
    }
    if (level > prevLevel + 1) {
      addIssue(
        'warning',
        '1.3.1 Info & Relationships (A)',
        `Skipped heading level from <h${prevLevel}> to <h${level}> ("${text.slice(0, 40)}").`,
        `Change <h${level}> to <h${prevLevel + 1}> to preserve a logical screen-reader outline.`
      );
    }
    prevLevel = level;
  }

  // 3. Check <img> alt attributes
  const imgMatches = [...html.matchAll(/<img\b([^>]*)>/gi)];
  for (const m of imgMatches) {
    const attrs = m[1];
    const altMatch = attrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (!altMatch) {
      addIssue('error', '1.1.1 Non-text Content (A)', 'Image is missing an alt attribute.', 'Add descriptive alt text or alt="" if strictly decorative.');
    } else {
      const altVal = (altMatch[1] ?? altMatch[2] ?? '').trim().toLowerCase();
      if (/^(image of|picture of|photo of)\b/.test(altVal)) {
        addIssue('info', '1.1.1 Non-text Content (A)', `Alt text starts with redundant phrase: "${altVal}".`, 'Describe the purpose or subject directly without saying "image of".');
      }
    }
  }

  // 4. Check links for empty text, generic labels, or PDF warnings
  const linkMatches = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  for (const m of linkMatches) {
    const attrs = m[1];
    const innerText = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const ariaLabel = attrs.match(/\baria-label\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const accessibleName = (ariaLabel ? (ariaLabel[1] ?? ariaLabel[2]) : innerText).trim();
    const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const href = (hrefMatch ? (hrefMatch[1] ?? hrefMatch[2]) : '').trim();

    if (!accessibleName) {
      addIssue('error', '2.4.4 Link Purpose (A)', `Link to "${href || '(empty)'}" has no accessible text.`, 'Provide descriptive link text inside <a>.');
    } else if (GENERIC_LINK_TEXTS.has(accessibleName.toLowerCase())) {
      addIssue('warning', '2.4.4 Link Purpose (A)', `Non-descriptive link text "${accessibleName}".`, 'Replace with specific text explaining the destination (e.g., "Download FY2027 Budget Ordinance").');
    }

    if (/\.pdf(\?|$)/i.test(href) && !/pdf/i.test(accessibleName)) {
      addIssue('info', 'Section 508 Document Access', `Link to PDF (${href}) does not indicate file format or offer an HTML alternative.`, 'Note "(PDF)" in the link text and provide an accessible HTML summary.');
    }
  }

  // 5. Check tables for <caption> and <th scope>
  const tableMatches = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)];
  for (const m of tableMatches) {
    const inner = m[1];
    if (!/<caption\b/i.test(inner)) {
      addIssue('warning', '1.3.1 Info & Relationships (A)', 'Data table is missing a <caption> element.', 'Add a <caption> describing the table data for screen reader navigation.');
    }
    if (!/<th\b[^>]*\bscope\s*=/i.test(inner)) {
      addIssue('warning', '1.3.1 Info & Relationships (A)', 'Data table headers are missing scope="col" or scope="row".', 'Add scope="col" to column headers and scope="row" to row headers.');
    }
  }

  // 6. Check for raw ALL CAPS paragraphs (harder to read for dyslexia / screen readers)
  const plainText = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const longCaps = plainText.match(/\b[A-Z]{5,}(?:\s+[A-Z]{4,}){3,}\b/g);
  if (longCaps && longCaps.length > 0) {
    addIssue('info', '1.4.8 Visual Presentation (AAA / Plain Language)', 'Long block of ALL CAPS text found.', 'Use sentence case with CSS styling rather than typing in all capital letters.');
  }

  // 7. Check for bold-only fake headings (<p><strong>Title</strong></p>)
  const fakeHeadings = html.match(/<p>\s*<(strong|b)>[^<]{4,80}<\/\1>\s*<\/p>/gi) || [];
  if (fakeHeadings.length > 0) {
    addIssue('warning', '1.3.1 Info & Relationships (A)', `Detected ${fakeHeadings.length} paragraph(s) styled entirely in bold that may be fake headings.`, 'Use real semantic headings (<h2>, <h3>) instead of bold paragraphs.');
  }

  const grade = score >= 95 ? 'AAA / AA Pass' : score >= 80 ? 'AA Needs Review' : 'Non-Compliant';
  return {
    score,
    grade,
    compliant: issues.filter((i) => i.severity === 'error').length === 0 && score >= 85,
    issueCount: issues.length,
    issues
  };
}

export function auditEntireSite(db) {
  const pages = db.prepare('SELECT id, slug, title, department, status, content_html FROM pages').all();
  const news = db.prepare('SELECT id, slug, title, body_html FROM news_releases').all();
  const results = [];
  let totalScore = 0;

  for (const p of pages) {
    const report = auditHtmlAccessibility(p.content_html, p.title);
    db.prepare('UPDATE pages SET wcag_score = ?, wcag_issues_json = ? WHERE id = ?')
      .run(report.score, JSON.stringify(report.issues), p.id);
    results.push({ type: 'page', id: p.id, slug: p.slug, title: p.title, department: p.department, status: p.status, ...report });
    totalScore += report.score;
  }

  for (const n of news) {
    const report = auditHtmlAccessibility(n.body_html, n.title);
    results.push({ type: 'news', id: n.id, slug: n.slug, title: n.title, department: 'Public Information', status: 'published', ...report });
    totalScore += report.score;
  }

  const avgScore = results.length ? Math.round(totalScore / results.length) : 100;
  const totalErrors = results.reduce((sum, r) => sum + r.issues.filter((i) => i.severity === 'error').length, 0);
  const totalWarnings = results.reduce((sum, r) => sum + r.issues.filter((i) => i.severity === 'warning').length, 0);

  return {
    auditedAt: new Date().toISOString(),
    averageScore: avgScore,
    totalItems: results.length,
    totalErrors,
    totalWarnings,
    compliantItems: results.filter((r) => r.compliant).length,
    items: results
  };
}

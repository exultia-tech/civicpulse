/**
 * Strict server-side HTML sanitizer (defense-in-depth).
 * Aligns with client-side Sanitizer API / DOMPurify allowlist so rules never conflict.
 */

export const ALLOWED_ELEMENTS = [
  'p', 'br', 'hr', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'small', 'code', 'pre', 'blockquote',
  'a', 'img', 'figure', 'figcaption',
  'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'section', 'article', 'aside', 'div', 'span', 'details', 'summary', 'time', 'abbr', 'address'
];

export const ALLOWED_ATTRIBUTES = [
  'href', 'title', 'target', 'rel',
  'src', 'alt', 'width', 'height', 'loading',
  'class', 'id', 'lang', 'dir', 'datetime',
  'scope', 'colspan', 'rowspan', 'headers', 'open'
];

const ALLOWED_TAG_SET = new Set(ALLOWED_ELEMENTS);
const ALLOWED_ATTR_SET = new Set(ALLOWED_ATTRIBUTES);
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'form', 'input', 'textarea', 'select', 'button']);

export function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isSafeUrl(raw = '') {
  const cleaned = raw.replace(/[\u0000-\u0020]+/g, '').trim().toLowerCase();
  if (!cleaned) return true;
  if ((cleaned.startsWith('/') && !cleaned.startsWith('//')) || cleaned.startsWith('#') || cleaned.startsWith('./') || cleaned.startsWith('../')) {
    return true;
  }
  return cleaned.startsWith('http://') || cleaned.startsWith('https://') || cleaned.startsWith('mailto:') || cleaned.startsWith('tel:');
}

export function sanitizeHtml(dirty = '') {
  if (typeof dirty !== 'string' || !dirty) return '';
  let out = dirty;

  // Strip HTML comments
  out = out.replace(/<!--[\s\S]*?-->/g, '');

  // Drop dangerous tags together with their contents
  for (const tag of DROP_WITH_CONTENT) {
    const pairRe = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
    out = out.replace(pairRe, '');
    const selfRe = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
    out = out.replace(selfRe, '');
  }

  // Filter every remaining tag and its attributes
  out = out.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g, (match, closing, rawTag, rawAttrs) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAG_SET.has(tag)) {
      return '';
    }
    if (closing) {
      return `</${tag}>`;
    }

    const keptAttrs = [];
    const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let m;
    let hasTargetBlank = false;
    while ((m = attrRegex.exec(rawAttrs)) !== null) {
      const attrName = m[1].toLowerCase();
      const attrVal = m[2] ?? m[3] ?? m[4] ?? '';
      if (attrName.startsWith('on') || attrName === 'style' || attrName === 'srcdoc') continue;
      if (!ALLOWED_ATTR_SET.has(attrName)) continue;

      if (attrName === 'href' || attrName === 'src') {
        if (!isSafeUrl(attrVal)) continue;
      }
      if (attrName === 'target' && attrVal === '_blank') {
        hasTargetBlank = true;
      }
      if (attrName === 'open' && tag === 'details') {
        keptAttrs.push('open');
      } else {
        keptAttrs.push(`${attrName}="${escapeHtml(attrVal)}"`);
      }
    }

    if (tag === 'a' && hasTargetBlank && !keptAttrs.some((a) => a.startsWith('rel='))) {
      keptAttrs.push('rel="noopener noreferrer"');
    }
    if (tag === 'img' && !keptAttrs.some((a) => a.startsWith('alt='))) {
      keptAttrs.push('alt=""');
    }

    const isVoid = tag === 'br' || tag === 'hr' || tag === 'img';
    const attrStr = keptAttrs.length ? ' ' + keptAttrs.join(' ') : '';
    return isVoid ? `<${tag}${attrStr}>` : `<${tag}${attrStr}>`;
  });

  return out.trim();
}

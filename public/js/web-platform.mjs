/**
 * CivicPulse Modern Web Platform Utilities
 * Follows modern-web-guidance standards:
 * - Native Sanitizer API (Element.prototype.setHTML) with conditional DOMPurify fallback
 * - Conditional Popover & Invoker Commands polyfill feature detection
 * - Native <dialog> light-dismiss fallback when closedBy is missing + returnValue reset
 * - Single-tree Responsive Navbar ResizeObserver + Anchor Positioning fallback
 * - :user-invalid ARIA synchronization + centralized polite live region announcer
 */

const SANITIZER_ELEMENTS = [
  'p', 'br', 'hr', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'small', 'code', 'pre', 'blockquote',
  'a', 'img', 'figure', 'figcaption',
  'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'section', 'article', 'aside', 'div', 'span', 'details', 'summary', 'time', 'abbr', 'address'
];

const SANITIZER_ATTRIBUTES = [
  'href', 'title', 'target', 'rel',
  'src', 'alt', 'width', 'height', 'loading',
  'class', 'id', 'lang', 'dir', 'datetime',
  'scope', 'colspan', 'rowspan', 'headers', 'open'
];

// 1. Conditional progressive-enhancement polyfills (NEVER loaded unconditionally)
export function loadConditionalPolyfills() {
  if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
    import('/vendor/popover-polyfill/popover.min.js').catch(() => {});
  }
  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    import('/vendor/invokers-polyfill/invoker.min.js').catch(() => {});
  }
}

// 2. Sanitizer API with conditional DOMPurify fallback matching native Sanitizer behavior
let domPurifyPromise = null;
function loadDOMPurify() {
  domPurifyPromise ??= import('/vendor/dompurify/purify.es.mjs').then((mod) => mod.default ?? mod);
  return domPurifyPromise;
}

export async function safeSetHTML(el, html) {
  const input = String(html || '');
  if ('setHTML' in Element.prototype) {
    try {
      el.setHTML(input, { sanitizer: { elements: SANITIZER_ELEMENTS, attributes: SANITIZER_ATTRIBUTES } });
      return;
    } catch {
      // Fall through to DOMPurify if browser supports older experimental Sanitizer signature
    }
  }
  const DOMPurify = await loadDOMPurify();
  el.innerHTML = DOMPurify.sanitize(input, {
    ALLOWED_TAGS: [...SANITIZER_ELEMENTS, '#text'],
    ALLOWED_ATTR: SANITIZER_ATTRIBUTES,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    KEEP_CONTENT: false
  });
}

// 3. Centralized Polite Live Region Announcer (WCAG 4.1.3)
let _announcer = null;
let _announceTimer = null;

export function getAnnouncer() {
  if (!_announcer) {
    _announcer = document.createElement('div');
    _announcer.setAttribute('aria-live', 'polite');
    _announcer.setAttribute('aria-atomic', 'true');
    _announcer.className = 'visually-hidden';
    document.body.append(_announcer);
  }
  return _announcer;
}

export function announcePolite(message, delayMs = 150) {
  const region = getAnnouncer();
  clearTimeout(_announceTimer);
  region.textContent = '';
  _announceTimer = setTimeout(() => {
    region.textContent = message;
  }, delayMs);
}

// 4. Native <dialog> enhancements: returnValue reset + closedby="any" pointer-bounds fallback
export function enhanceDialogs(root = document) {
  const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  for (const dialog of root.querySelectorAll('dialog')) {
    if (dialog.dataset.ogwDialogBound) continue;
    dialog.dataset.ogwDialogBound = '1';

    dialog.addEventListener('close', () => {
      // Prevent stale returnValue leaking across subsequent Esc dismissals
      queueMicrotask(() => { dialog.returnValue = ''; });
    });

    if (!supportsClosedBy && dialog.getAttribute('closedby') === 'any') {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    }
  }
}

// 5. :user-invalid ARIA synchronization + fallback for older browsers
export function initAccessibleFormValidation(root = document) {
  const supportsUserInvalid = typeof CSS !== 'undefined' && CSS.supports?.('selector(:user-invalid)');
  const flagged = new WeakSet();
  const announced = new WeakSet();
  const dirtyState = new WeakMap();
  let announcedField = null;

  const linkError = (el, shown) => {
    const errorId = el.dataset?.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const spokenText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => n.replaceWith(`${n.getAttribute('aria-label')}: `));
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };

  const announceFieldError = (el) => {
    const error = el.dataset?.error ? document.getElementById(el.dataset.error) : null;
    if (!error) return;
    const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
    announcedField = el;
    announcePolite(label + spokenText(error), 450);
  };

  const syncAria = (el, shouldAnnounce = false) => {
    if (!el?.matches?.('input, select, textarea')) return;
    let isInvalid = false;
    if (supportsUserInvalid) {
      isInvalid = el.matches(':user-invalid');
    } else {
      const state = dirtyState.get(el);
      isInvalid = Boolean(state?.hasBlurred && state?.hasInteracted && !el.validity.valid);
      el.classList.toggle('user-invalid-fallback', isInvalid);
      el.classList.toggle('user-valid-fallback', Boolean(state?.hasBlurred && state?.hasInteracted && el.validity.valid));
    }

    if (isInvalid) {
      if (shouldAnnounce && !announced.has(el)) {
        announceFieldError(el);
        announced.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        getAnnouncer().textContent = '';
        announcedField = null;
      }
    }
  };

  const primeFields = (scope) => {
    scope.querySelectorAll('input, select, textarea').forEach((el) => {
      if (!el.hasAttribute('aria-invalid')) el.setAttribute('aria-invalid', 'false');
    });
  };
  primeFields(root);

  root.addEventListener('blur', (e) => {
    const el = e.target;
    if (!el?.matches?.('input, select, textarea')) return;
    const st = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    st.hasBlurred = true;
    dirtyState.set(el, st);
    syncAria(el, true);
  }, true);

  root.addEventListener('input', (e) => {
    const el = e.target;
    if (!el?.matches?.('input, select, textarea')) return;
    const st = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    st.hasInteracted = true;
    dirtyState.set(el, st);
    if (el.hasAttribute('aria-invalid')) syncAria(el, false);
  });

  root.addEventListener('change', (e) => {
    const el = e.target;
    if (!el?.matches?.('input, select, textarea')) return;
    const st = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    st.hasInteracted = true;
    st.hasBlurred = true;
    dirtyState.set(el, st);
    syncAria(el, true);
  }, true);

  root.addEventListener('invalid', (e) => {
    const el = e.target;
    dirtyState.set(el, { hasInteracted: true, hasBlurred: true });
    announced.add(el);
    syncAria(el, false);
  }, true);

  root.addEventListener('reset', (e) => {
    setTimeout(() => {
      for (const el of e.target.elements || []) {
        dirtyState.delete(el);
        el.classList?.remove('user-invalid-fallback', 'user-valid-fallback');
        syncAria(el, false);
      }
    });
  }, true);

  return { primeFields };
}

// 6. Responsive Single-Tree Navbar (measures inline fit dynamically, zero hardcoded breakpoints)
export function initResponsiveNavbar(headerEl) {
  if (!headerEl) return;
  const inner = headerEl.querySelector('.header-inner');
  const menu = headerEl.querySelector('#site-menu');
  if (!inner || !menu) return;

  let lastCollapsedWidth = 0;

  const positionFallbackSubmenu = (trigger, submenu) => {
    if (CSS.supports?.('position-area', 'block-end')) return;
    const tr = trigger.getBoundingClientRect();
    const sr = submenu.getBoundingClientRect();
    let top = tr.bottom + 8;
    if (top + sr.height > window.innerHeight && tr.top - sr.height - 8 > 0) {
      top = tr.top - sr.height - 8;
    }
    const left = Math.max(8, Math.min(tr.left, window.innerWidth - sr.width - 8));
    submenu.style.top = `${top}px`;
    submenu.style.left = `${left}px`;
  };

  const syncLayout = () => {
    const wasWide = headerEl.classList.contains('is-wide');
    const currentWidth = headerEl.clientWidth;
    if (!wasWide && lastCollapsedWidth > 0 && currentWidth <= lastCollapsedWidth) {
      return; // Avoid thrashing when shrinking while already collapsed
    }

    const wasMenuOpen = !wasWide && menu.matches?.(':popover-open, .\\:popover-open');
    headerEl.classList.add('is-measuring');
    headerEl.classList.add('is-wide');
    menu.removeAttribute('popover');

    // Measure natural inline width
    const fitsWide = inner.scrollWidth <= inner.clientWidth + 2;

    if (fitsWide) {
      lastCollapsedWidth = 0;
      headerEl.classList.add('is-wide');
      menu.removeAttribute('popover');
    } else {
      lastCollapsedWidth = currentWidth;
      headerEl.classList.remove('is-wide');
      menu.setAttribute('popover', 'auto');
      if (wasMenuOpen && typeof menu.showPopover === 'function') {
        try { menu.showPopover(); } catch {}
      }
    }

    // Sync nested dropdown submenus (inline disclosure when narrow, popover when wide)
    for (const dropdown of headerEl.querySelectorAll('.nav-dropdown')) {
      const trigger = dropdown.querySelector('.dropdown-trigger');
      const submenu = dropdown.querySelector('.dropdown-list');
      if (!trigger || !submenu) continue;
      if (fitsWide) {
        submenu.setAttribute('popover', 'auto');
        submenu.hidden = false;
      } else {
        submenu.removeAttribute('popover');
        submenu.hidden = true;
      }
      trigger.setAttribute('aria-expanded', 'false');
    }

    requestAnimationFrame(() => headerEl.classList.remove('is-measuring'));
  };

  // Bind nested dropdown behaviors once
  for (const dropdown of headerEl.querySelectorAll('.nav-dropdown')) {
    if (dropdown.dataset.navBound) continue;
    dropdown.dataset.navBound = '1';
    const trigger = dropdown.querySelector('.dropdown-trigger');
    const submenu = dropdown.querySelector('.dropdown-list');
    if (!trigger || !submenu) continue;
    let hoverPreview = false;

    submenu.addEventListener('toggle', (e) => {
      const isOpen = e.newState === 'open';
      trigger.setAttribute('aria-expanded', String(isOpen));
      if (!isOpen) hoverPreview = false;
      if (isOpen && headerEl.classList.contains('is-wide')) {
        positionFallbackSubmenu(trigger, submenu);
      }
    });

    trigger.addEventListener('click', (e) => {
      if (!headerEl.classList.contains('is-wide')) {
        submenu.hidden = !submenu.hidden;
        trigger.setAttribute('aria-expanded', String(!submenu.hidden));
      } else if (hoverPreview) {
        // Pin open instead of toggling closed when clicked during hover preview
        hoverPreview = false;
        e.preventDefault();
      }
    });

    dropdown.addEventListener('pointerenter', (e) => {
      if (!headerEl.classList.contains('is-wide')) return;
      if (e.pointerType === 'touch' || !window.matchMedia('(hover: hover)').matches) return;
      if (!submenu.matches?.(':popover-open, .\\:popover-open') && typeof submenu.showPopover === 'function') {
        try {
          hoverPreview = true;
          submenu.showPopover({ source: trigger });
        } catch {}
      }
    });

    dropdown.addEventListener('pointerleave', () => {
      if (hoverPreview && typeof submenu.hidePopover === 'function') {
        try { submenu.hidePopover(); } catch {}
        hoverPreview = false;
      }
    });

    dropdown.addEventListener('focusout', (e) => {
      if (!headerEl.classList.contains('is-wide')) return;
      if (e.relatedTarget && !dropdown.contains(e.relatedTarget) && typeof submenu.hidePopover === 'function') {
        try { submenu.hidePopover(); } catch {}
      }
    });
  }

  const ro = new ResizeObserver(() => syncLayout());
  ro.observe(headerEl);
  ro.observe(menu);
  syncLayout();
  return { syncLayout };
}

export function escapeText(str = '') {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

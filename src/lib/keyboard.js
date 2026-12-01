/**
 * Shared Keyboard-First Navigation Engine for RetailFlow ERP
 * Provides consistent Enter / Arrow / Tab / Ctrl+Enter traversal across
 * modals, forms, sidebars, tabs, and global app navigation.
 */

export function isEditableElement(el) {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest?.('[role="combobox"], [role="radiogroup"]'));
}

export function getFocusableControls(container) {
  if (!container) return [];
  const selector = [
    'input:not([disabled]):not([type="hidden"]):not([type="file"]):not([tabindex="-1"])',
    'select:not([disabled]):not([tabindex="-1"])',
    'textarea:not([disabled]):not([tabindex="-1"])',
    '[data-kb-focusable="true"]:not([tabindex="-1"])'
  ].join(', ');

  return Array.from(container.querySelectorAll(selector)).filter(el => {
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetParent !== null;
  });
}

export function focusElement(el) {
  if (!el) return false;
  el.focus();
  if (typeof el.select === 'function' && el.tagName === 'INPUT') {
    const type = (el.type || 'text').toLowerCase();
    if (!['checkbox', 'radio', 'date', 'time', 'file', 'button', 'submit'].includes(type)) {
      el.select();
    }
  }
  return true;
}

/**
 * Advances focus sequentially through form controls inside a container.
 * Blurs <select> controls before moving so Chromium native popups close cleanly.
 */
export function advanceFormFocus(currentEl, container, { direction = 1, onEnd } = {}) {
  const controls = getFocusableControls(container);
  if (!controls.length) return false;

  if (currentEl?.tagName === 'SELECT') {
    currentEl.blur?.();
  }

  const idx = controls.indexOf(currentEl);
  // Defer focus to next animation frame so Enter keyup/keypress never leaks into a newly focused <select>
  const runFocus = (targetEl) => {
    requestAnimationFrame(() => focusElement(targetEl));
  };

  if (idx === -1) {
    runFocus(controls[0]);
    return true;
  }

  const nextIdx = idx + direction;
  if (nextIdx >= 0 && nextIdx < controls.length) {
    runFocus(controls[nextIdx]);
    return true;
  }

  if (direction > 0 && typeof onEnd === 'function') {
    requestAnimationFrame(() => onEnd());
    return true;
  }
  return false;
}

/**
 * Reusable keydown handler for standard modal/card forms.
 * - Enter inside <input> or <select> advances to the next field (never submits prematurely).
 * - Ctrl+Enter / Cmd+Enter submits from any field (including <textarea>).
 */
export function handleLinearFormKeyDown(e, container, { onSubmit } = {}) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    if (e.target?.tagName === 'SELECT') e.target.blur?.();
    onSubmit?.();
    return;
  }

  if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;

  const target = e.target;
  if (!target) return;

  // Allow Enter inside textarea for newlines, and on explicit buttons/links
  if (target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON' || target.tagName === 'A') return;
  // Let Combobox handle its own Enter selection when its dropdown is open
  if (target.closest?.('.combobox-wrapper')) return;

  if (target.tagName === 'INPUT' || target.tagName === 'SELECT') {
    e.preventDefault();
    e.stopPropagation();
    advanceFormFocus(target, container, {
      direction: 1,
      onEnd: () => {
        const submitBtn = container?.querySelector('[data-submit="true"], button[type="submit"], [data-nav="save_btn"]');
        if (submitBtn && !submitBtn.disabled) {
          submitBtn.focus();
        }
      }
    });
  }
}

export const GLOBAL_SHORTCUTS = [
  { keys: 'Ctrl K', label: 'Open Command Palette', category: 'General' },
  { keys: 'Shift ?', label: 'Keyboard Shortcuts Guide', category: 'General' },
  { keys: 'Alt 1', label: 'Billing Counter (POS)', category: 'Navigation' },
  { keys: 'Alt 2', label: 'Sales Bills History', category: 'Navigation' },
  { keys: 'Alt 3', label: 'Executive Dashboard', category: 'Navigation' },
  { keys: 'Alt 4', label: 'Customer Khata (Receivables)', category: 'Navigation' },
  { keys: 'Alt 5', label: 'Supplier Khata & Purchases', category: 'Navigation' },
  { keys: 'Alt 6', label: 'Item Catalog & Stock', category: 'Navigation' },
  { keys: 'Alt 7', label: 'GST Tax Reports', category: 'Navigation' },
  { keys: 'Alt 8', label: 'Day Book & Ledger', category: 'Navigation' },
  { keys: 'Alt 9', label: 'My Business Hub', category: 'Navigation' },
  { keys: 'Alt N', label: 'New Sales Bill', category: 'Quick Actions' },
  { keys: 'Alt P', label: 'Record Supplier Purchase Bill', category: 'Quick Actions' },
  { keys: 'Alt X', label: 'Quick Export / Import Hub', category: 'Quick Actions' },
  { keys: 'Enter', label: 'Advance to next field / add line row', category: 'Forms & Tables' },
  { keys: 'Ctrl ↵', label: 'Save active bill or modal form', category: 'Forms & Tables' },
  { keys: '↑ / ↓', label: 'Move vertically across table rows or sidebar', category: 'Forms & Tables' },
  { keys: '← / →', label: 'Switch tabs or settlement modes', category: 'Forms & Tables' },
  { keys: 'Esc', label: 'Close open dialog or palette', category: 'Forms & Tables' },
];

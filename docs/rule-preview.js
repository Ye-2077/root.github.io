(() => {
  const rulebook = document.querySelector('.rulebook');
  const preview = document.getElementById('rule-preview');
  const triggerSelector = 'a.reference';
  const gap = 7;
  const margin = 12;
  let trigger;
  let closeTimer;

  function getPreviewRows(target) {
    const rows = [target];
    if (target.hasAttribute('data-chapter')) return rows;
    for (let sibling = target.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
      if (!sibling.id.startsWith(target.id + '.') && !sibling.classList.contains('rule-intro')) break;
      rows.push(sibling);
    }
    return rows;
  }

  function makePreviewRow(row) {
    const copy = row.cloneNode(true);
    copy.removeAttribute('id');
    copy.removeAttribute('tabindex');
    for (const element of copy.querySelectorAll('[id], [tabindex]')) {
      element.removeAttribute('id');
      element.removeAttribute('tabindex');
    }
    for (const controls of copy.querySelectorAll('.copy-rule')) controls.remove();
    for (const link of copy.querySelectorAll('a')) link.replaceWith(...link.childNodes);
    return copy;
  }

  function positionPreview() {
    if (!trigger) return;
    const anchor = trigger.getBoundingClientRect();
    const height = document.documentElement.clientHeight;
    const width = document.documentElement.clientWidth;
    const toolbar = document.querySelector('.site-header').getBoundingClientRect().bottom;
    const topLimit = Math.max(margin, toolbar + gap);
    if (anchor.bottom <= toolbar || anchor.top >= height) {
      closePreview();
      return;
    }

    preview.style.maxHeight = '';
    const below = Math.max(0, height - anchor.bottom - gap - margin);
    const above = Math.max(0, anchor.top - topLimit - gap);
    const openAbove = preview.offsetHeight > below && above > below;
    preview.style.maxHeight = `${Math.min(preview.offsetHeight, openAbove ? above : below)}px`;
    const left = Math.max(margin, Math.min(anchor.left, width - preview.offsetWidth - margin));
    const top = openAbove ? anchor.top - gap - preview.offsetHeight : anchor.bottom + gap;
    preview.style.left = `${left}px`;
    preview.style.top = `${top}px`;
  }

  function closePreview() {
    clearTimeout(closeTimer);
    trigger?.removeAttribute('aria-describedby');
    trigger = null;
    preview.hidden = true;
  }

  function deferClose(next, keepKeyboardFocus = true) {
    if (next instanceof Node && (trigger?.contains(next) || preview.contains(next))) return;
    if (keepKeyboardFocus && trigger?.matches(':focus-visible')) return;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(closePreview, 260);
  }

  function openPreview(link) {
    clearTimeout(closeTimer);
    if (link === trigger) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target || !target.matches('[data-rule], [data-chapter]')) return;
    closePreview();
    trigger = link;
    preview.classList.toggle('section-preview', target.classList.contains('section-heading'));
    preview.replaceChildren(...getPreviewRows(target).map(makePreviewRow));
    preview.hidden = false;
    preview.scrollTop = 0;
    link.setAttribute('aria-describedby', preview.id);
    positionPreview();
  }

  rulebook.addEventListener('pointerover', event => {
    const link = event.target.closest(triggerSelector);
    if (link && event.pointerType !== 'touch') openPreview(link);
  });

  rulebook.addEventListener('pointerout', event => {
    if (event.pointerType !== 'touch' && trigger?.contains(event.target)) deferClose(event.relatedTarget);
  });

  rulebook.addEventListener('focusin', event => {
    const link = event.target.closest(triggerSelector);
    if (link?.matches(':focus-visible')) openPreview(link);
  });

  rulebook.addEventListener('focusout', event => {
    if (trigger?.contains(event.target)) deferClose(event.relatedTarget, false);
  });

  rulebook.addEventListener('click', event => {
    if (event.target.closest(triggerSelector)) closePreview();
  });

  function scrollPreviewWithWheel(event) {
    if (event.ctrlKey || !event.deltaY || preview.scrollHeight <= preview.clientHeight) return;
    const units = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? preview.clientHeight : 1;
    event.preventDefault();
    preview.scrollTop += event.deltaY * units;
  }

  rulebook.addEventListener('wheel', event => {
    if (trigger?.contains(event.target)) scrollPreviewWithWheel(event);
  }, { passive: false });

  preview.addEventListener('wheel', scrollPreviewWithWheel, { passive: false });

  preview.addEventListener('pointerenter', () => clearTimeout(closeTimer));
  preview.addEventListener('pointerleave', event => deferClose(event.relatedTarget));
  addEventListener('resize', positionPreview);
  addEventListener('scroll', positionPreview, { passive: true });
  addEventListener('hashchange', closePreview);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      closePreview();
      return;
    }
    if (!trigger || document.activeElement !== trigger ||
        preview.scrollHeight <= preview.clientHeight) return;
    const distance = {
      ArrowUp: -28,
      ArrowDown: 28,
      PageUp: -preview.clientHeight,
      PageDown: preview.clientHeight,
    }[event.key];
    if (!distance) return;
    event.preventDefault();
    preview.scrollTop += distance;
  });
})();

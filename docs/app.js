(() => {
  const header = document.querySelector('.site-header');
  const chapters = [...document.querySelectorAll('[data-chapter]')];
  const directory = document.querySelector('.directory');
  const navLinks = new Map([...directory.querySelectorAll('[data-chapter-link]')].map(link => [link.dataset.chapterLink, link]));
  const groupLinks = new Map([...header.querySelectorAll('[data-group-link]')].map(link => [link.dataset.groupLink, link]));
  const searchButton = header.querySelector('[data-search]');
  const menuButton = header.querySelector('[data-menu]');
  const closeMenuButton = directory.querySelector('[data-close-menu]');
  const rulebook = document.querySelector('.rulebook');
  const iconNames = new Map([...rulebook.querySelectorAll('img[data-symbol]')].map(icon => [icon.dataset.symbol, icon.alt]));
  const copyNotice = document.querySelector('.copy-notice');
  const dialog = document.querySelector('.search-dialog');
  const query = dialog.querySelector('input');
  const results = dialog.querySelector('.search-results');
  const status = dialog.querySelector('.search-status');
  const moreButton = dialog.querySelector('.more-results');

  let activeChapter;
  let activeGroup;
  let scrollFrame;
  let copyNoticeTimeout;
  let matches = [];
  let searchIndex;
  let terms = [];
  const PAGE_SIZE = 16;

  function showChapter(chapter) {
    if (activeChapter === chapter) return;
    navLinks.get(activeChapter?.id)?.removeAttribute('aria-current');
    activeChapter = chapter;
    const selectedLink = navLinks.get(chapter.id);
    selectedLink.setAttribute('aria-current', 'location');
    if (activeGroup !== chapter.dataset.group) {
      groupLinks.get(activeGroup)?.removeAttribute('aria-current');
      activeGroup = chapter.dataset.group;
      groupLinks.get(activeGroup).setAttribute('aria-current', 'location');
    }
  }

  function updateReadingPosition() {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = requestAnimationFrame(() => {
      const cutoff = header.getBoundingClientRect().bottom + 32;
      const index = chapters.findIndex(chapter => chapter.getBoundingClientRect().top > cutoff);
      showChapter(index < 0 ? chapters.at(-1) : chapters[Math.max(0, index - 1)]);
    });
  }

  function displayMenu(open, restoreFocus = true) {
    document.body.classList.toggle('menu-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
    closeMenuButton.hidden = !open;
    if (open) {
      const link = navLinks.get(activeChapter?.id) ?? directory.querySelector('a');
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: 'nearest' });
    } else if (restoreFocus) {
      menuButton.focus();
    }
  }

  function readableText(element) {
    if (!element) return '';
    if (!element.querySelector('img.rule-icon')) return element.textContent;
    const copy = element.cloneNode(true);
    for (const icon of copy.querySelectorAll('img.rule-icon')) icon.replaceWith(icon.alt);
    return copy.textContent;
  }

  function getRuleBody(row) {
    const body = row.querySelector('.rule-body');
    if (body?.matches('table')) {
      return [...body.rows].map(line => [...line.cells].map(cell => cell.textContent.trim()).join('\t')).join('\n');
    }
    return readableText(body).trim();
  }

  function copyViaSelection(value) {
    const previousFocus = document.activeElement;
    const field = document.createElement('textarea');
    field.className = 'copy-fallback';
    field.value = value;
    field.readOnly = true;
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      previousFocus?.focus({ preventScroll: true });
    }
  }

  async function copyRule(button) {
    const rule = button.closest('[data-rule]');
    const title = readableText(rule.querySelector('.rule-label'));
    const body = getRuleBody(rule);
    const value = [`${rule.id} ${title}`, body].filter(Boolean).join('\n');
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        copied = true;
      }
    } catch {
      // Use the selection fallback when clipboard permissions are unavailable.
    }
    if (!copied) {
      try {
        copied = copyViaSelection(value);
      } catch {
        copied = false;
      }
    }
    copyNotice.textContent = copied ? `已复制条款 ${rule.id}` : '复制未成功，请选中文字后手动复制';
    copyNotice.classList.add('visible');
    clearTimeout(copyNoticeTimeout);
    copyNoticeTimeout = setTimeout(() => {
      copyNotice.classList.remove('visible');
      copyNotice.textContent = '';
    }, 2500);
  }

  function normalize(value) {
    for (const [symbol, name] of iconNames) value = value.replaceAll(symbol, name);
    return value.normalize('NFKC').trim().toLowerCase();
  }

  function indexRules() {
    return chapters.flatMap(chapter => {
      const name = chapter.querySelector('.chapter-title').textContent;
      const entries = [...chapter.querySelectorAll('[data-rule], :scope > .rule-intro')];
      const rules = entries.map(row => {
        let anchor = row;
        if (!row.id) anchor = row.previousElementSibling?.matches('[data-rule]') ? row.previousElementSibling : chapter;
        const title = readableText(anchor.querySelector('.rule-label, .chapter-title')) || name;
        const text = row.matches('.rule-intro') ? row.textContent : getRuleBody(row);
        return { id: anchor.id, title: title.replace(/。$/, ''), chapter: name, chapterId: chapter.id, text: text.trim().replace(/\s+/g, ' ') };
      });
      return [{ id: chapter.id, title: name, chapter: name, chapterId: chapter.id, text: '' }, ...rules];
    }).map(record => ({
      ...record,
      keys: [record.id, record.title, record.text, record.chapter].map(normalize),
    }));
  }

  function collectMatches() {
    const value = normalize(query.value);
    terms = value.split(/\s+/).filter(Boolean);
    matches = [];
    if (terms.length) {
      searchIndex ??= indexRules();
      const selected = new Map();
      for (const record of searchIndex) {
        const [id, title, body, chapter] = record.keys;
        if (!terms.every(term => record.keys.some(key => key.includes(term)))) continue;
        const matchedLocally = terms.some(term => id.includes(term) || title.includes(term) || body.includes(term));
        if (!matchedLocally) continue;
        let rank = 0;
        for (const term of terms) {
          rank += id === term ? 100 : id.startsWith(term + '.') ? 45
            : title === term ? 65 : title.includes(term) ? 40 : body.includes(term) ? 15 : chapter.includes(term) ? 4 : 0;
        }
        const previous = selected.get(record.id);
        if (!previous || previous.rank < rank || (previous.rank === rank && !previous.text)) {
          selected.set(record.id, { ...record, rank });
        }
      }
      matches = [...selected.values()].sort((a, b) => b.rank - a.rank);
    }

    results.replaceChildren();
    status.textContent = terms.length ? (matches.length ? `找到 ${matches.length} 条结果` : '没有找到相符的规则') : '输入关键词或条款编号';
    appendResults();
  }

  function emphasize(node, text) {
    if (!text) return;
    const matcher = new RegExp(terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|'), 'gi');
    let cursor = 0;
    for (const match of text.matchAll(matcher)) {
      node.append(text.slice(cursor, match.index));
      const mark = document.createElement('mark');
      mark.textContent = match[0];
      node.append(mark);
      cursor = match.index + match[0].length;
    }
    node.append(text.slice(cursor));
  }

  function makeResult(record) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = '#' + record.id;
    link.className = 'search-result';
    const context = document.createElement('span');
    context.className = 'result-context';
    context.textContent = record.id === record.chapterId ? record.id : `${record.id} · ${record.chapter}`;
    const title = document.createElement('span');
    title.className = 'result-title';
    emphasize(title, record.title);
    link.append(context, title);
    if (record.text) {
      const preview = document.createElement('span');
      preview.className = 'result-preview';
      const found = terms.map(term => record.keys[2].indexOf(term)).filter(index => index >= 0);
      const start = found.length ? Math.max(0, Math.min(...found) - 22) : 0;
      const end = Math.min(record.text.length, start + 95);
      emphasize(preview, (start ? '…' : '') + record.text.slice(start, end) + (end < record.text.length ? '…' : ''));
      link.append(preview);
    }
    item.append(link);
    return item;
  }

  function appendResults() {
    const shown = results.childElementCount;
    results.append(...matches.slice(shown, shown + PAGE_SIZE).map(makeResult));
    moreButton.hidden = matches.length <= results.childElementCount;
  }

  function openSearch() {
    if (dialog.open) return;
    dialog.showModal();
    query.focus();
    query.select();
  }

  function goTo(anchor) {
    const target = document.getElementById(anchor.slice(1));
    if (!target) return;
    if (location.hash !== anchor) history.pushState(null, '', anchor);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
    updateReadingPosition();
  }

  searchButton.hidden = false;
  menuButton.hidden = false;
  document.body.classList.add('enhanced');
  updateReadingPosition();

  addEventListener('scroll', updateReadingPosition, { passive: true });
  addEventListener('resize', updateReadingPosition);
  addEventListener('hashchange', updateReadingPosition);
  menuButton.addEventListener('click', () => displayMenu(!document.body.classList.contains('menu-open')));
  closeMenuButton.addEventListener('click', () => displayMenu(false));
  directory.addEventListener('click', event => {
    const link = event.target.closest('a[data-chapter-link]');
    if (link && document.body.classList.contains('menu-open') && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      displayMenu(false, false);
      goTo(link.hash);
    }
  });
  document.addEventListener('click', event => {
    if (document.body.classList.contains('menu-open') && !directory.contains(event.target) && !menuButton.contains(event.target)) {
      displayMenu(false);
    }
  });

  rulebook.addEventListener('click', event => {
    const button = event.target.closest('[data-copy-rule]');
    if (button) void copyRule(button);
  });

  searchButton.addEventListener('click', openSearch);
  dialog.querySelector('[data-close-search]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  query.addEventListener('input', collectMatches);
  moreButton.addEventListener('click', () => {
    const shown = results.childElementCount;
    appendResults();
    results.children[shown]?.firstElementChild.focus();
  });
  results.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    dialog.close();
    goTo(link.hash);
  });
  dialog.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const links = [...results.querySelectorAll('a')];
    const focused = links.indexOf(document.activeElement);
    if (event.key === 'Enter' && event.target === query && links[0]) {
      event.preventDefault();
      links[0].click();
    } else if (event.key === 'ArrowDown' && links[focused + 1] && (focused >= 0 || event.target === query)) {
      event.preventDefault();
      links[focused + 1].focus();
    } else if (event.key === 'ArrowUp' && focused >= 0) {
      event.preventDefault();
      (links[focused - 1] ?? query).focus();
    }
  });
  document.addEventListener('keydown', event => {
    const inMenu = document.body.classList.contains('menu-open');
    if (event.key === 'Escape' && inMenu) displayMenu(false);
    if (event.key === 'Tab' && inMenu) {
      const focusable = [...directory.querySelectorAll('button:not([hidden]), a')];
      const current = focusable.indexOf(document.activeElement);
      const next = event.shiftKey ? (current <= 0 ? focusable.at(-1) : null)
        : (current < 0 || current === focusable.length - 1 ? focusable[0] : null);
      if (next) { event.preventDefault(); next.focus(); }
    }
    if (event.key !== '/' || event.isComposing || event.altKey || event.metaKey || event.ctrlKey || dialog.open || inMenu) return;
    if (event.target.closest?.('input, textarea, [contenteditable]')) return;
    event.preventDefault();
    openSearch();
  });
})();

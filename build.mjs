import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const project = fileURLToPath(new URL('.', import.meta.url));
const source = readFileSync(join(project, 'rules.zh-CN.txt'), 'utf8');
const lines = source.split(/\r?\n/);
const chapterPattern = /^(\d+|[A-Z])\. (.+)$/;
const rulePattern = /^((?:\d+|[A-Z])(?:\.\d+)+) (.+)$/;
const subrulePattern = /^( +)([IVX]+|[a-z])\. (.+)$/;
const referencePattern = /(?<![\w.])(?:\d+(?:\.\d+)+|[A-Z](?:\.\d+)+)(?:\.[IVX]+[a-z]?)?(?![\w]|\.\w)|(?<=（)(?:\d+|[A-Z])(?=）)/g;
const headings = new Set();
const chapters = [];
let chapter;
let subsection;
let parent;
let roman;

for (const line of lines.slice(lines.findIndex(line => chapterPattern.test(line)))) {
  const chapterMatch = line.match(chapterPattern);
  const ruleMatch = line.match(rulePattern);
  const subruleMatch = line.match(subrulePattern);
  if (chapterMatch) {
    const [, id, title] = chapterMatch;
    chapter = { id, title, rows: [] };
    chapters.push(chapter);
    headings.add(id);
    subsection = null;
    parent = id;
  } else if (ruleMatch) {
    const [, id, title] = ruleMatch;
    const isSubsection = id.split('.').length === 2 && !title.includes('。');
    const [label, ...rest] = title.split('。');
    const body = rest.length ? rest.join('。').trimStart() : '';
    const row = { id, label, body, isSubsection, subsection };
    chapter.rows.push(row);
    headings.add(id);
    if (isSubsection) subsection = row;
    parent = id;
    roman = null;
  } else if (subruleMatch) {
    const [, indent, marker, title] = subruleMatch;
    const [label, ...rest] = title.split('。');
    const body = rest.join('。').trimStart();
    const nested = indent.length > 2;
    if (!nested) roman = marker;
    const id = nested ? `${parent}.${roman}${marker}` : `${parent}.${marker}`;
    chapter.rows.push({ id, label, body, marker, subsection, nested });
    headings.add(id);
  } else if (line.trim()) {
    const previous = chapter.rows.at(-1);
    if (line.includes('　') && ['5.2.1', '5.2.2'].includes(parent)) {
      (previous.table ??= []).push(line.split('　'));
    } else {
      chapter.rows.push({ body: line, subsection });
    }
  }
}

function escape(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function linked(value) {
  const text = escape(value).replace(referencePattern, id =>
    headings.has(id) ? `<a class="reference" href="#${id}">${id}</a>` : id
  );
  return inlineIcons.reduce((html, [symbol, label, file]) =>
    html.replaceAll(symbol, renderIcon(symbol, label, file)), text);
}

function renderIcon(symbol, label, file, decorative = false) {
  const alt = decorative ? '' : label;
  const original = decorative ? '' : ` data-symbol="${symbol}"`;
  return `<img class="rule-icon" src="rule-icons/${file}.png" width="20" height="20" alt="${alt}"${original}>`;
}

const groups = [
  { id: 'basics', title: '基础规则', chapters: chapters.slice(0, 5) },
  { id: 'factions', title: '阵营规则', chapters: chapters.slice(5, 18) },
  { id: 'appendices', title: '附录', chapters: chapters.slice(18) },
];
const items = [
  ['🥾', '鞋子', 'shoe'],
  ['⚔️', '宝剑', 'sword'],
  ['🏹', '弓弩', 'crossbow'],
  ['🎒', '背包', 'backpack'],
  ['🍵', '茶', 'tea'],
  ['🪙', '钱', 'coin'],
  ['🔨', '锤子', 'hammer'],
  ['🔥', '火把', 'torch'],
];
const inlineIcons = [
  ...items,
  ['✅', '受雇时行动图标', 'when-hired'],
  ['🌲', '能力图标', 'ability'],
  ['🌅', '清晨开始时行动图标', 'birdsong'],
  ['☀️ ①', '白天一次行动图标', 'daylight-once'],
];

function renderCopyButton(id) {
  return `<button type="button" class="rule-tool copy-rule" data-copy-rule aria-label="复制条款 ${id}" title="复制条款"><span class="copy-icon" aria-hidden="true"></span></button>`;
}

function renderRow(row) {
  const { id, label, body, marker, nested, isSubsection, table } = row;
  if (!id) return `<p class="rule-intro">${linked(body)}</p>`;
  if (isSubsection) {
    return `<div class="section-heading" id="${id}" data-rule tabindex="-1">
      <h3 class="section-title"><span class="section-number">${id}</span> <span class="rule-label">${escape(label)}</span></h3>
    </div>`;
  }

  let content = body ? `<p class="rule-body">${linked(body)}</p>` : '';
  if (table) {
    const [head, ...entries] = table;
    content = `<table class="rule-body" aria-label="${escape(label)}">
      <thead><tr>${head.map(value => `<th scope="col">${escape(value)}</th>`).join('')}</tr></thead>
      <tbody>${entries.map(([name, value]) => `<tr><th scope="row">${escape(name)}</th><td>${escape(value)}</td></tr>`).join('')}</tbody>
    </table>`;
  }
  return `<div class="rule${marker ? ' subrule' : ''}${nested ? ' nested' : ''}" id="${id}" data-rule tabindex="-1">
    <span class="rule-number">${marker ? marker + '.' : id}</span>
    <div class="rule-heading"><strong class="rule-label">${linked(label)}</strong>${renderCopyButton(id)}</div>${content ? `\n    ${content}` : ''}
  </div>`;
}

function renderChapter({ id, title, rows }, group) {
  const avatar = group.id === 'factions'
    ? `<img class="faction-avatar" src="faction-avatars/${id}.png" width="100" height="100" alt="" loading="lazy" decoding="async">`
    : '';
  return `<section class="chapter" id="${id}" data-chapter="${id}" data-group="${group.id}" tabindex="-1">
    <div class="chapter-heading">
      <h2><span class="chapter-number">${id}.</span> <span class="chapter-title">${escape(title)}</span>${avatar}</h2>
    </div>
    ${rows.map(renderRow).join('\n')}
  </section>`;
}

const navigation = groups.map(group => `<div class="nav-group">
  <h3>${group.title}</h3>
  <ul>${group.chapters.map(({ id, title }) =>
    `<li><a href="#${id}" data-chapter-link="${id}"><span class="nav-number" aria-hidden="true">${id}</span>${escape(title)}</a></li>`
  ).join('')}</ul>
</div>`).join('\n');

const indexTitle = 'ROOT 森林法则 · 茂林源记';
const description = '《茂林源记》简体中文规则手册。按章节浏览基础规则、各阵营规则和附录，也可搜索关键词或条款编号。';
const legend = items.map(([symbol, label, file]) => `<li>${renderIcon(symbol, label, file, true)}${label}</li>`).join('');
const allChapters = groups.map(group =>
  `<div class="chapter-group" id="${group.id}">${group.chapters.map(entry => renderChapter(entry, group)).join('\n')}</div>`
).join('\n');
const sourceUrl = source.match(/^图标核对来源\s+(https:\/\/\S+)/m)?.[1];

if (!sourceUrl || chapters.length !== 26 || headings.size < 674) {
  throw new Error('规则文本缺少来源、章节或条款。');
}

writeFileSync(join(project, 'docs/index.html'), `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <meta name="theme-color" content="#233728">
  <title>${indexTitle}</title>
  <link rel="icon" href="favicon.png" type="image/png">
  <link rel="stylesheet" href="styles.css">
  <script src="app.js" defer></script>
  <script src="rule-preview.js" defer></script>
</head>
<body id="top">
  <a class="skip-link" href="#rules">跳到规则正文</a>
  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="#top" aria-label="ROOT 森林法则首页">
        <span class="brand-root">ROOT</span><span class="brand-label">森林法则</span>
      </a>
      <nav class="header-nav" aria-label="规则分类">
        ${groups.map(group => `<a href="#${group.id}" data-group-link="${group.id}">${group.title}</a>`).join('')}
      </nav>
      <div class="header-actions">
        <button type="button" class="search-button" data-search hidden>
          <span class="search-icon" aria-hidden="true"></span><span>搜索规则</span><kbd>/</kbd>
        </button>
        <button type="button" class="menu-button" data-menu hidden aria-controls="directory" aria-expanded="false">目录</button>
      </div>
    </div>
  </header>
  <main class="site-main">
    <div class="reader-bar">
      <h1>简体中文规则手册</h1>
      <details class="legend">
        <summary>物品图例</summary>
        <ul>${legend}</ul>
      </details>
    </div>

    <div class="reader" id="rules" tabindex="-1">
      <aside class="directory" id="directory" aria-label="目录" tabindex="-1">
        <div class="directory-inner">
          <div class="directory-heading"><h2>规则目录</h2><button type="button" data-close-menu hidden>关闭</button></div>
          <nav aria-label="章节目录">${navigation}</nav>
        </div>
      </aside>
      <article class="rulebook" aria-label="规则正文">${allChapters}</article>
    </div>
  </main>

  <footer class="site-footer">
    <div>
      <p>《茂林源记》简体中文译文</p>
      <a href="#top">回到顶部</a>
      <a href="https://rules.ledergames.com/?product=root">Leder Games 官方规则</a>
      <p class="site-disclaimer">本站为玩家制作的非官方简体中文译本，仅供交流与分享。ROOT 游戏、相关美术及商标的权利归各自权利人所有。规则如有出入，请以 Leder Games 官方版本为准。</p>
    </div>
  </footer>

  <div class="rule-preview" id="rule-preview" role="tooltip" hidden></div>

  <div class="copy-notice" role="status" aria-live="polite"></div>

  <dialog class="search-dialog" aria-labelledby="search-title">
    <div class="search-heading">
      <h2 id="search-title">搜索规则</h2>
      <button class="close-search" type="button" data-close-search>关闭 <kbd>Esc</kbd></button>
    </div>
    <label class="search-field">
      <span class="search-icon" aria-hidden="true"></span>
      <input type="search" aria-label="关键词或条款编号" placeholder="试试「伏击」或「4.3.1」" autocomplete="off" spellcheck="false">
    </label>
    <p class="search-status" aria-live="polite">输入关键词或条款编号</p>
    <ul class="search-results"></ul>
    <button class="more-results" type="button" hidden>显示更多结果</button>
  </dialog>
</body>
</html>
`);

console.log(`生成 ${chapters.length} 章与 ${headings.size} 个章节及条款锚点。`);

'use strict';

const LABELS = {
  english: ['Search settings', 'No matching settings'],
  chinese: ['搜索设置', '未找到匹配的设置'],
  german: ['Einstellungen durchsuchen', 'Keine passenden Einstellungen'],
  french: ['Rechercher un réglage', 'Aucun réglage trouvé'],
  russian: ['Поиск настроек', 'Настройки не найдены'],
  korean: ['설정 검색', '일치하는 설정이 없습니다'],
  japanese: ['設定を検索', '一致する設定はありません'],
  spanish: ['Buscar ajustes', 'No se encontraron ajustes'],
  italian: ['Cerca impostazioni', 'Nessuna impostazione trovata'],
  portuguese: ['Pesquisar configurações', 'Nenhuma configuração encontrada'],
};
let sequence = 0;
const normalize = text => String(text || '').normalize('NFKC').toLowerCase()
  .normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').replace(/\s+/g, ' ').trim();
const synonyms = [
  [/音色|voice|声音/, '音色 声音 voice'],
  [/密钥|秘密|api key|secret/, '密钥 秘密 api key secret apikey'],
  [/倍速|语速|speed/, '倍速 语速 speed rate'],
  [/跟随|follow/, '跟随 滚动 自动跟随 follow scroll'],
  [/高亮|highlight/, '高亮 标记 highlight'],
  [/续读|阅读位置|reading position/, '续读 历史 进度 resume history reading position'],
  [/缓存|cache/, '缓存 cache'],
  [/分段|chunk/, '分段 切段 chunk'],
  [/缓冲|buffer|prefetch|提前准备/, '缓冲 预加载 预取 buffer prefetch'],
  [/公式|formula|数学|math reading/, '公式 数学 math formula latex'],
  [/表格|表头|table reading|table header/, '表格 表头 table'],
  [/自定义|custom/, '自定义 custom'],
  [/迷你目录|mini outline/, '迷你目录 mini outline toc'],
  [/目录宽度|outline width/, '目录宽度 outline width'],
  [/透明背景|transparent background/, '透明背景 transparent background'],
  [/悬浮播放控制|floating playback controls/, '悬浮播放控制 floating playback controls'],
  [/悬浮播放按钮样式|floating playback button style/, '悬浮播放按钮样式 floating playback button style'],
  [/悬浮工具栏朗读图标|floating toolbar reading icon/, '悬浮工具栏朗读图标 floating toolbar reading icon editing toolbar'],
  [/接口类型|api type/, '接口类型 api type byok'],
  [/语音接口地址|speech endpoint/, '语音接口地址 speech endpoint byok'],
];

function installSettingsSearch(tabs, language, sections, setIcon) {
  const doc = tabs.ownerDocument;
  if (!doc) return;
  const [label, empty] = LABELS[language] || LABELS.english;
  const id = 'cozy-settings-search-' + ++sequence;
  const box = doc.createElement('div');
  box.className = 'cozy-settings-search';
  const icon = doc.createElement('span');
  icon.setAttribute('aria-hidden', 'true'); setIcon?.(icon, 'search');
  const input = doc.createElement('input');
  input.type = 'search'; input.placeholder = label; input.autocomplete = 'off';
  input.spellcheck = false; input.maxLength = 128;
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-label', label);
  input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-controls', id);
  const results = doc.createElement('div');
  results.id = id; results.className = 'cozy-setting-results'; results.setAttribute('role', 'listbox');
  results.setAttribute('aria-label', label);
  const none = doc.createElement('div');
  none.className = 'cozy-setting-empty'; none.setAttribute('aria-live', 'polite'); none.textContent = empty;
  box.append(icon, input, results, none); tabs.before(box);

  let active = 0;
  function clear() {
    results.replaceChildren(); results.hidden = none.hidden = true;
    input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant');
  }
  function select(index, scroll = true) {
    const choices = results.children;
    if (!choices.length) return;
    choices[active]?.setAttribute('aria-selected', 'false');
    active = (index + choices.length) % choices.length;
    choices[active].setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', choices[active].id);
    if (scroll) choices[active].scrollIntoView?.({ block: 'nearest' });
  }
  function search() {
    clear();
    const query = normalize(input.value.slice(0, 128));
    if (!query) return;
    const words = query.replace(/自动(跟随|滚动)/g, '跟随').replace(/auto[- ]follow/g, 'follow')
      .replace(/迷你目录(?=[^ ])/g, '迷你目录 ').replace(/跳过(公式|表格)/g, '$1').split(' '), matches = [];
    for (const [button, page] of sections()) {
      const category = button.textContent;
      let groupName = '';
      // Never index field values, selected options, preview text or secrets.
      for (const row of page.querySelectorAll('h3, .setting-item, .reader-setup-preview, details:not(.cozy-help) > summary')) {
        const hidden = row.closest('[hidden]');
        if (hidden && hidden !== page) continue;
        if (row.tagName === 'H3' || row.classList.contains('cozy-reader-settings-heading')) { groupName = row.textContent; continue; }
        const preview = row.classList.contains('reader-setup-preview');
        const summary = row.tagName === 'SUMMARY';
        const name = (summary ? row : row.querySelector(preview ? '.reader-setup-actions button' : '.setting-item-name'))?.textContent?.trim();
        if (!name) continue;
        const description = row.querySelector('.setting-item-description')?.textContent || '';
        const title = normalize(name);
        const heading = normalize([title, row.dataset.searchName, row.dataset.keywords].join(' '));
        const aliases = synonyms.filter(([pattern]) => pattern.test(heading)).map(([, labels]) => labels);
        const section = row.parentElement?.closest('details')?.querySelector('summary')?.textContent;
        const haystack = normalize([heading, category, groupName, section, description, ...aliases,
          preview ? '语音试听 试音 test voice preview' : ''].join(' '));
        if (!words.every(word => haystack.includes(word))) continue;
        const score = title === query ? 0 : title.includes(query) ? 1 : words.every(w => title.includes(w)) ? 2
          : words.every(w => heading.includes(w)) ? 3 : words.every(w => [heading, ...aliases].some(label => label.includes(w))) ? 4 : 5;
        matches.push({ name, category, button, row, score });
      }
    }
    none.hidden = !!matches.length;
    if (!matches.length) return;
    for (const { name, category, button, row } of matches.sort((a,b) => a.score - b.score)) {
      const choice = doc.createElement('button');
      choice.type = 'button'; choice.tabIndex = -1; choice.id = id + '-' + results.childElementCount;
      choice.setAttribute('role','option');
      choice.setAttribute('aria-label', name + ' · ' + category);
      const group = doc.createElement('span'); group.textContent = category;
      choice.append(name, group);
      choice.addEventListener('click', () => {
        input.value = ''; clear(); button.click();
        for (let parent = row.closest('details'); parent; parent = parent.parentElement?.closest('details')) parent.open = true;
        const help = row.querySelector('.cozy-help');
        if (help && words.some(word => normalize(help.textContent).includes(word))) help.open = true;
        // Focus the row, not an action (notably reset, export or online consent).
        if (row.tagName !== 'SUMMARY') row.tabIndex = -1;
        row.classList.add('cozy-setting-target');
        row.addEventListener('blur', () => row.classList.remove('cozy-setting-target'), { once:true });
        row.focus({ preventScroll: true }); row.scrollIntoView?.({ block:'center' });
      });
      results.append(choice);
    }
    results.hidden = false; input.setAttribute('aria-expanded', 'true');
    select(0, false);
  }
  clear();
  tabs.addEventListener('click', () => { input.value = ''; clear(); });
  input.addEventListener('input', search);
  input.addEventListener('focus', () => { if (input.value && results.hidden) search(); });
  box.addEventListener('focusout', event => {
    if (event.relatedTarget && !box.contains(event.relatedTarget)) clear();
  });
  input.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape' && input.value) { input.value = ''; clear(); }
    else if (results.hidden) return;
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') select(active + (event.key === 'ArrowDown' ? 1 : -1));
    else if (event.key === 'Enter') results.children[active]?.click();
    else return;
    event.preventDefault(); event.stopPropagation();
  });
}

module.exports = { installSettingsSearch };

const test=require('node:test');
const assert=require('node:assert/strict');
const { JSDOM }=require('jsdom');
const { PAGES,createSettingsPages }=require('./settings-pages');
const { LANGUAGES, translate }=require('./i18n');
const { settingsFixture }=require('./test-helpers/settings-fixture.cjs');
const fs=require('node:fs');
const path=require('node:path');

test('search navigates tabs and folded groups without submitting settings or indexing values', t => {
  const {dom,doc,plugin}=settingsFixture('chinese','mimo-tts',{mimoSecretName:'private-reference',speechTerms:'private-term'});
  t.after(()=>dom.window.close());
  const before=JSON.stringify(plugin.settings);
  const input=doc.querySelector('.cozy-settings-search input');
  const search=value=>{input.focus();input.value=value;input.dispatchEvent(new dom.window.Event('input'));return [...doc.querySelectorAll('.cozy-setting-results [role=option]')];};
  const key=value=>input.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));
  for (const query of ['private-reference','private-term','fake-test-key']) assert.equal(search(query).length,0);
  assert.equal(search('迷你目录宽度')[0].firstChild.textContent,'目录宽度');
  const result=search('透明背景')[0];assert.ok(result);
  key('Enter');
  assert.equal(doc.activeElement.querySelector('.setting-item-name').textContent,'透明背景');
  assert.ok(doc.activeElement.closest('details').open);
  assert.equal(doc.activeElement.closest('[role=tabpanel]').dataset.settingsPage,'playback');
  assert.equal(input.value,'');
  const matches=search('跟随');assert.ok(matches.length>1);
  key('ArrowDown');assert.equal(input.getAttribute('aria-activedescendant'),matches[1].id);
  key('Escape');assert.equal(input.getAttribute('aria-expanded'),'false');
  assert.ok(search('语音试听').length);key('Enter');
  assert.ok(doc.activeElement.classList.contains('reader-setup-preview'));
  assert.ok(search('恢复全部默认设置').length);key('Enter');
  assert.equal(plugin.saves,0);assert.equal(JSON.stringify(plugin.settings),before);
  assert.equal(plugin.settingsPreview,undefined);
});

test('Chinese labels can be found by their public English names', t => {
  const {dom,doc}=settingsFixture('chinese','byok-tts');
  t.after(()=>dom.window.close());
  const input=doc.querySelector('.cozy-settings-search input');
  for (const [query,name] of [['Outline width','目录宽度'],['Transparent background','透明背景'],
    ['API profile','接口配置'],['Floating playback controls','悬浮播放控制']]) {
    input.focus();input.value=query;input.dispatchEvent(new dom.window.Event('input'));
    const labels=[...doc.querySelectorAll('.cozy-setting-results [role=option]')].map(row=>row.firstChild.textContent);
    assert.ok(labels.includes(name),query);
  }
});

test('engine overview uses safe voice labels and credential references, never API secret contents', t => {
  const {dom,doc,plugin,tab}=settingsFixture('chinese','openrouter-tts',{openRouterVoice:'user-voice-id',openRouterSecretName:'private-name'});
  t.after(()=>dom.window.close());
  plugin.app.secretStorage.getSecret=()=>assert.fail('must not read a secret');
  const text=()=>doc.querySelector('.cozy-engine-overview').textContent;
  assert.match(text(),/OpenRouter.*自定义音色.*待授权/);
  plugin.settings.openRouterConsent=true;tab.refreshOverview();
  assert.match(text(),/配置已填/);assert.doesNotMatch(text(),/private-name|user-voice-id/);
  plugin.settings.openRouterCredentialSource='key-file';
  plugin.settings.openRouterKeyPath=''; tab.refreshOverview();
  assert.match(text(),/待填写密钥路径/);
  assert.ok(!doc.querySelector('.reader-setup-preview').previousElementSibling.closest('details'));
  assert.match(doc.querySelector('.reader-setup-preview').textContent,/计费/);
  assert.ok([...doc.querySelectorAll('.cozy-help')].every(section=>!section.open));
  assert.equal(plugin.saves,0);
});

test('settings pages use one visible panel and keyboard-accessible tabs without writing preferences',()=>{
  const dom=new JSDOM('<main></main>'),doc=dom.window.document,selected=[];
  const pages=createSettingsPages(doc.querySelector('main'),'chinese',undefined,id=>selected.push(id));
  const tabs=[...doc.querySelectorAll('[role=tab]')];
  assert.deepEqual(tabs.map(el=>el.textContent),['语音引擎','播放与界面','阅读内容','导出与存储','隐私与帮助']);
  assert.deepEqual(selected,[]);
  assert.equal(doc.querySelectorAll('[role=tabpanel]:not([hidden])').length,1);
  tabs[2].click(); assert.equal(pages.academic.hidden,false); assert.equal(pages.engine.hidden,true);
  tabs[2].dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  assert.equal(doc.activeElement,tabs[3]); assert.equal(pages.storage.hidden,false);
  tabs[3].dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'End',bubbles:true}));
  assert.equal(doc.activeElement,tabs[4]);
  tabs[4].dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Home',bubbles:true}));
  assert.equal(doc.activeElement,tabs[0]);
  assert.equal(tabs.filter(el=>el.tabIndex===0).length,1);
  for (const tab of tabs) assert.equal(doc.getElementById(tab.getAttribute('aria-controls')).getAttribute('aria-labelledby'),tab.id);
  dom.window.close();
});

test('actual settings retain all groups and place global reset last without changing secrets',async()=>{
  const {dom,doc,plugin,tab,rows}=settingsFixture('english','mimo-tts',{readingProfile:'custom'});
  const group=name=>rows.find(row=>row.nameEl.textContent===name)?.settingEl.closest('[role=tabpanel]')?.dataset.settingsPage;
  assert.equal(group('Settings language'),undefined);
  for(const [name,page] of [ ['Reading method','engine'],['Allow MiMo online processing','engine'],
    ['Online playback buffering','playback'],['Highlight color','playback'],['Copilot chat reading','playback'],
    ['Formula reading','academic'],['PDF footnote reading','academic'],['Overwrite original PDF for bookmarks by default','academic'],
    ['Audio export save location','storage'],['Clean temporary audio','storage'],['Clear temporary data','storage'],
    ['Diagnostic logging','privacy'],['Feedback and bug reports','privacy'],['Restore all default settings','privacy'] ]) assert.equal(group(name),page,name);
  assert.equal(doc.querySelector('[data-settings-page=privacy]').lastElementChild.querySelector('.setting-item-name').textContent,'Restore all default settings');
  assert.equal(rows.filter(row => row.nameEl.textContent === 'Restore this page defaults').length, 5);
  const before=JSON.stringify(plugin.settings);
  doc.querySelectorAll('[role=tab]')[3].click();
  assert.equal(plugin.saves,0); assert.equal(JSON.stringify(plugin.settings),before);
  const location=rows.find(row=>row.nameEl.textContent==='Audio export save location');
  await location.change('custom-folder');
  assert.equal(doc.querySelector('[role=tabpanel]:not([hidden])').dataset.settingsPage,'storage');
  assert.ok(doc.querySelector('[data-settings-page=storage]').textContent.includes('Custom audio folder'));
  plugin.settings.settingsLanguage='portuguese';tab.display();
  assert.equal(doc.querySelector('[role=tabpanel]:not([hidden])').dataset.settingsPage,'storage');
  assert.equal(doc.querySelector('[role=tab][aria-selected=true]').textContent,'Exportação e armazenamento');
  dom.window.close();
});

test('all languages and engine branches render five panels with unchanged setting values',()=>{
  for(const language of Object.keys(LANGUAGES)) for(const engine of ['local-cosyvoice','system-tts','edge-tts','azure-speech','openrouter-tts','mimo-tts','byok-tts']){
    const {dom,doc,plugin}=settingsFixture(language,engine);
    assert.equal(doc.querySelectorAll('[role=tab]').length,PAGES.length,`${language}/${engine}`);
    assert.equal(doc.querySelectorAll('[role=tabpanel]:not([hidden])').length,1);
    assert.equal(plugin.settings.speechEngine,engine);assert.equal(plugin.settings.settingsLanguage,language);
    assert.equal(plugin.saves,0);
    const privacy = doc.querySelector('[data-settings-page=privacy]');
    assert.equal(privacy.firstElementChild.querySelector('.setting-item-name').textContent,
      translate(language, 'General privacy (all speech engines)', '通用隐私说明（适用于所有语音模式）'));
    assert.equal(privacy.firstElementChild.querySelector('.setting-item-description').textContent,
      translate(language, 'The plugin provides no developer-operated relay for reading text or API keys and has no built-in usage telemetry. Online reading sends text to your selected speech service or configured endpoint. Local wrappers and third-party programs control their own network behavior.',
        '插件不提供用于中转朗读正文或 API 密钥的开发者服务器，也不内置使用情况遥测。在线朗读文本发送给你选择或配置的语音服务；本地包装脚本、第三方程序的网络行为由它们自身决定。'));
    dom.window.close();
  }
});
test('buffer strategy selection is explicit, preserves on-demand and does not change text limits', async () => {
  const { dom, plugin, rows } = settingsFixture();
  const row = rows.find(item => item.nameEl.textContent === 'Online playback buffering');
  const caps = plugin.settings.onlineChunkLimits;
  assert.equal(plugin.settings.continuousListening, false);
  await row.change('continuous');
  assert.equal(plugin.settings.continuousListening, true); assert.equal(plugin.settings.onlinePrefetchChunks, 1);
  await row.change('0');
  assert.equal(plugin.settings.continuousListening, false); assert.equal(plugin.settings.onlinePrefetchChunks, 0);
  await row.change('1');
  assert.equal(plugin.settings.continuousListening, false); assert.equal(plugin.settings.onlinePrefetchChunks, 1);
  assert.equal(plugin.settings.onlineChunkLimits, caps); dom.window.close();
});

test('buffering copy distinguishes segment synthesis from sentence grouping and folds technical details', () => {
  for (const language of ['english', 'chinese']) {
    const { dom, doc, rows } = settingsFixture(language);
    const row = rows.find(item => item.nameEl.textContent === (language === 'chinese' ? '在线播放缓冲' : 'Online playback buffering'));
    const description = row.settingEl.querySelector('.setting-item-description').textContent;
    assert.match(description, language === 'chinese' ? /按常规分段合成/ : /normal segments/);
    assert.doesNotMatch(description, /220|900|12.35/);
    const details = [...doc.querySelectorAll('[data-settings-page=playback] details')].find(el => el.querySelector('summary').textContent === (language === 'chinese' ? '分段与缓冲说明' : 'How buffering works'));
    assert.ok(details); assert.equal(details.open, false);
    assert.match(details.textContent, /220/); assert.match(details.textContent, /900/);
    assert.match(details.textContent, language === 'chinese' ? /均衡不是逐句合成/ : /Balanced is not one request per sentence/);
    assert.match(details.textContent, language === 'chinese' ? /依次衔接/ : /plays these parts in order/);
    dom.window.close();
  }
});

test('compact header language control saves the language and preserves the current settings page',async()=>{
  const {dom,doc,plugin}=settingsFixture('chinese');
  const commands = [];
  plugin.addCommand = command => { commands.push(command); return command; };
  const add = require('./command-language').localizedCommands(plugin, require('./i18n').translate);
  add('停止朗读', { id: 'stop-reading', name: 'Stop voice reading' });
  assert.equal(commands[0].name, '停止朗读');
  const header=doc.querySelector('.note-reader-settings-header');
  assert.equal(header.querySelector('strong').textContent,'CozyCat Read Aloud');
  assert.equal(header.querySelectorAll('.setting-item').length,0);
  const language=header.querySelector('select');
  assert.equal(language.options.length,10);
  assert.equal(language.getAttribute('aria-label'),'设置语言');
  assert.equal(language.title,'设置语言');
  doc.querySelectorAll('[role=tab]')[2].click();
  const before=JSON.stringify({...plugin.settings,settingsLanguage:'portuguese'});
  language.value='portuguese';
  language.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(plugin.saves,1);
  assert.equal(JSON.stringify(plugin.settings),before);
  assert.equal(doc.querySelector('[role=tabpanel]:not([hidden])').dataset.settingsPage,'academic');
  assert.equal(doc.querySelector('.note-reader-settings-language').value,'portuguese');
  assert.equal(doc.activeElement, doc.querySelector('.note-reader-settings-language'));
  assert.equal(commands.length, 1);
  assert.equal(commands[0].name, 'Parar leitura');
  const note=[...doc.querySelectorAll('.setting-item-description')].find(el=>el.textContent.includes('Algumas instruções avançadas'));
  assert.equal(note.closest('[role=tabpanel]').dataset.settingsPage,'privacy');
  dom.window.close();
});

test('settings tabs stay in normal scroll flow instead of overlaying content; header can wrap',()=>{
  const {dom,doc}=settingsFixture();
  const style=doc.createElement('style');
  style.textContent=fs.readFileSync(path.join(__dirname,'../styles.css'),'utf8');doc.head.append(style);
  assert.equal(dom.window.getComputedStyle(doc.querySelector('.note-reader-settings-tabs')).position,'static');
  assert.equal(dom.window.getComputedStyle(doc.querySelector('.note-reader-settings-header')).flexWrap,'wrap');
  assert.equal(doc.querySelectorAll('.note-reader-settings-header').length,1);
  dom.window.close();
});

test('privacy page omits editorial and playback clutter and describes only its own reset', async () => {
  const { dom, doc, plugin, rows, modals } = settingsFixture('chinese');
  try {
    const panel = doc.querySelector('[data-settings-page=privacy]');
    assert.doesNotMatch(panel.textContent, /不能宣称|命令还包括/);
    const reset = rows.find(row => row.nameEl.textContent === '恢复本页默认设置' && row.settingEl.closest('[role=tabpanel]') === panel);
    assert.equal(reset.descEl.textContent, '关闭诊断日志，不影响其他页面设置。');
    plugin.runUserAction = async (_title, action) => action();
    const changes = [];
    plugin.resetSettingsToDefaults = async page => changes.push(page);
    reset.click();
    assert.match(modals.at(-1).contentEl.textContent, /关闭诊断日志，不影响其他页面设置/);
    assert.doesNotMatch(modals.at(-1).contentEl.textContent, /历史模式|合成相关/);
    await rows.at(-1).click();
    assert.deepEqual(changes, ['privacy']);
  } finally { dom.window.close(); }
});

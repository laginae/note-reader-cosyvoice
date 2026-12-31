'use strict';

const { parseTerms } = require('./speech-options');
const { workspaceFocus } = require('./workspace-focus');

function selectedTerm(value) {
  const term = String(value || '').trim();
  if (!term || term.length > 80 || /[=\x00-\x1f\u2028\u2029]/.test(term)) return '';
  if (/^(?:https?:\/\/|sk-|gh[pousr]_|github_pat_|bearer\s)/i.test(term)) return '';
  return term;
}

function mergeTerm(source, term, pronunciation) {
  const text = String(source || '');
  const to = String(pronunciation || '').trim();
  if (!selectedTerm(term) || term !== term.trim() || !to || /[\x00-\x1f\u2028\u2029]/.test(to)) return null;
  if (parseTerms(text).error) return null;
  const lines = text ? text.split(/\r?\n/) : [];
  const at = lines.findIndex(line => line.split('=',1)[0].trim() === term);
  lines[at < 0 ? lines.length : at] = term + ' = ' + to;
  const next = lines.join('\n');
  return parseTerms(next).error ? null : next;
}

function menuTerm(menu, plugin, text, valid, notify) {
  const term = selectedTerm(text);
  if (!term || !plugin.editPronunciation) return;
  const zh = plugin.settings.settingsLanguage === 'chinese';
  menu.addItem(item => {
    item.setSection?.('selection');
    item.setTitle(zh ? '设置选中文字的读音…' : 'Set pronunciation…').setIcon('book-a').onClick(() => {
      if (plugin.settings.readingContextMenu === false) return;
      if (!valid()) { notify(zh ? '原文已变化，请重新选择。' : 'Source changed. Select the term again.'); return; }
      plugin.editPronunciation(term);
    });
  });
}

function registerPronunciation(plugin, Modal, Notice) {
  plugin.editPronunciation = value => {
    const t = (en,zh) => plugin.settings.settingsLanguage === 'chinese' ? zh : en;
    const view = workspaceFocus(plugin.app.workspace).view;
    let raw = value;
    if (raw == null) {
      const doc = view?.contentEl?.ownerDocument;
      const selection = doc?.getSelection?.();
      if (selection?.anchorNode && view.contentEl.contains(selection.anchorNode)
        && view.contentEl.contains(selection.focusNode) && !selection.isCollapsed) raw = selection.toString();
      else if (view?.editor && view.getMode?.() !== 'preview') raw = view.editor.getSelection?.();
      if (!raw) raw = plugin.getSelectedText?.();
    }
    const term = selectedTerm(raw);
    if (!term) { new Notice(t('Select a single term of up to 80 characters without an equals sign.', '请选择不含等号的单行术语，最多 80 字符。')); return; }
    const existing = () => parseTerms(plugin.settings.speechTerms).rules.find(r => r.from === term)?.to || '';
    const original = existing();
    class TermModal extends Modal {
      onOpen() {
        const root = this.contentEl;
        root.createEl('h2',{ text: t('Set pronunciation', '设置读音') });
        root.createEl('p',{ text: term, cls:'cozy-rule-name' });
        const label = t('Pronunciation', '读作');
        const input = root.createEl('input', {cls:'cozy-rule-editor'});
        input.type='text'; input.maxLength=120; input.value=original;
        input.placeholder=label; input.setAttribute('aria-label',label); input.autocomplete='off';input.spellcheck=false;
        root.createEl('p',{cls:'setting-item-description',text:t(
          'Saved in plugin settings. Enables all dictionary rules for future readings. Online services receive the substituted text. The original document stays unchanged.',
          '保存在插件设置中，下次朗读起启用全部词典规则。在线语音服务会收到替换后的文本，不修改原文。')});
        const error=root.createEl('div',{cls:'mod-warning'}); error.setAttribute('role','alert');
        const actions=root.createDiv({cls:'modal-button-container'});
        const cancel=actions.createEl('button',{text:t('Cancel','取消')});
        cancel.addEventListener('click',()=>this.close());
        const save=actions.createEl('button',{cls:'mod-cta', text: plugin.settings.speechTermsEnabled
          ? t(original ? 'Update' : 'Save', original ? '更新读音' : '保存读音') : t('Save and enable dictionary','保存并启用词典')});
        const submit=async()=>{
          if(save.disabled) return;
          const before=plugin.settings.speechTerms, enabled=plugin.settings.speechTermsEnabled;
          if(existing()!==original){error.textContent=t('This rule changed. Reopen it to edit.', '这条规则已变化，请重新打开。');return;}
          const next=mergeTerm(before,term,input.value);
          if(next===null){error.textContent=t('Check the pronunciation or dictionary limits (120 characters, 100 rules).','请检查读音或词典上限：读音最多 120 字符，词典最多 100 条。');return;}
          save.disabled=true;
          plugin.settings.speechTerms=next; plugin.settings.speechTermsEnabled=true;
          try { await plugin.saveSettings(); }
          catch {
            if(plugin.settings.speechTerms===next){plugin.settings.speechTerms=before;plugin.settings.speechTermsEnabled=enabled;}
            error.textContent=t('Could not save the dictionary.', '词典保存失败。');save.disabled=false;return;
          }
          this.close();
          new Notice(t('Pronunciation saved for the next reading.', '读音已保存，下次朗读生效。'));
        };
        save.addEventListener('click',submit);
        input.addEventListener('keydown',event=>{
          if(event.key==='Enter' && !event.isComposing && event.keyCode!==229){event.preventDefault();void submit();}
        });
        input.focus(); input.select();
      }
      onClose(){ this.contentEl.empty(); }
    }
    new TermModal(plugin.app).open();
  };
  require('./command-language').localizedCommands(plugin, require('./i18n').translate)('设置选中文字的读音', {
    id: 'set-selection-pronunciation', name: 'Set pronunciation for selection', callback:()=>plugin.editPronunciation()});
}

module.exports = {selectedTerm, mergeTerm, registerPronunciation, menuTerm};

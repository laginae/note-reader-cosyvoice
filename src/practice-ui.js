'use strict';
const { Practice, practiceSentences } = require('@laginae/note-reader-core/practice');
const { getByokProfile, isLocalByokProfile } = require('./byok-tts');

function beginPractice(plugin, selection, Notice) {
  const options = plugin.nextPractice || {};
  plugin.nextPractice = null;
  if (options.mode === 'selection' && !selection) {
    new Notice(plugin.settings.settingsLanguage === 'chinese'
      ? '本次不是“只读选中内容”，未启用选区循环。' : 'Selection loop requires selection-only reading. Playing once.');
  }
  return new Practice(options, selection);
}

function practiceLabel(practice, zh) {
  if (!practice || practice.mode === 'off') return '';
  if (practice.mode === 'selection') return (practice.waiting ? (zh ? '跟读间隔 ' : 'Gap ')
    : (zh ? '选区循环 ' : 'Selection loop ')) + (practice.selectionPass || 1);
  const part = practice.slice || (practice.unit && !practice.binding?.hasCues && practice.multi);
  const unit = practice.waiting ? (zh ? '跟读间隔' : 'Gap') : part ? (zh ? '小段' : 'Part') : (zh ? '跟读' : 'Practice');
  const prefix = practice.slice ? (zh ? '小段 ' : 'Part ') + practice.slice + ' · ' : '';
  return prefix + (practice.slice && !practice.waiting ? (zh ? '跟读' : 'Practice') : unit) + ' ' + (practice.pass || 1) + '/' + (practice.mode === 'loop' ? '∞' : practice.mode);
}

function setUnit(practice, text, slice = null) {
  if (!practice) return;
  practice.slice = slice;
  practice.unit = text;
  practice.multi = practice.sentences && practiceSentences(text).length > 1;
}

function missingSelection(zh) {
  return zh ? '选区音频未全部保留，已结束循环，未重新合成。请缩短选区。'
    : 'Some selection audio is unavailable. Loop ended without resynthesizing. Try a shorter selection.';
}

// Reflect a pending loop in the scope selector without saving a preference.
function practiceScope(select, armed) {
  if (armed && select.beforePractice === undefined) {
    select.beforePractice = select.value;
    select.value = 'selection';
  } else if (!armed && select.beforePractice !== undefined) {
    if (select.value === 'selection') select.value = select.beforePractice;
    delete select.beforePractice;
  }
}

function showPractice(plugin, current, refresh, Modal, Setting) {
  const owner = current(), initial = owner || plugin.nextPractice;
  const zh = plugin.settings.settingsLanguage === 'chinese';
  const t = (en, cn) => zh ? cn : en;
  const saved = plugin.settings.practicePreset;
  let remember = !!saved;
  const preset = !owner && !initial && saved ? saved.split(':') : [];
  let mode = initial?.mode || preset[0] || 'off', gap = initial?.gap ?? preset[1] ?? '1';
  const modal = new Modal(plugin.app);
  modal.onOpen = () => {
    modal.titleEl.setText(t('Shadowing', '跟读模式'));
    const root = modal.contentEl;
    const multi = owner?.unit && !owner.binding?.hasCues && practiceSentences(owner.unit).length > 1;
    const options = [
      ['off', t('Off', '关闭')],
      ['loop', multi ? t('Loop current audio part', '循环当前小段') : t('Loop current sentence', '循环本句')],
      ...['2','3','5'].map(n=>[n, t('Each sentence: '+n+' plays', '每句播放 '+n+' 遍')]),
    ];
    if (!owner || owner.selection) options.push(['selection', t('Loop selection', '循环选区')]);
    const hint = multi
      ? t('No sentence timing. This part repeats as a whole.', '当前音频没有句子时间戳，将整小段重复播放。')
      : !owner ? t('For the next reading only. Selection loop requires Read selected text.', '仅用于下一次朗读。循环选区需配合“只读选中内容”。')
        : t('For this reading only.', '仅用于本次朗读。');
    let interval;
    new Setting(root).setName(t('Repeat', '重复方式')).setDesc(hint).addDropdown(drop => {
      for (const [value, label] of options) drop.addOption(value, label);
      drop.setValue(mode).onChange(value => { mode = value; interval?.setDisabled(mode === 'off'); });
    });
    new Setting(root).setName(t('Pause between plays', '跟读间隔')).addDropdown(drop => {
      interval = drop;
      drop.addOption('0',t('None','无'));
      for (const n of ['1','2','3']) drop.addOption(n, n + t(n === '1' ? ' second' : ' seconds',' 秒'));
      drop.addOption('match',t('Match playback length', '与朗读时长相同'))
        .setValue(gap).setDisabled(mode === 'off').onChange(value => { gap = value; });
    });
    new Setting(root).setName(t('Remember practice options', '记住跟读选项')).setDesc(t(
      'Recall repeats and pause when opening this dialog. Never auto-start or save selections.',
      '只记住次数与间隔，打开面板时可复用；不自动开启或保存选区。'))
      .addToggle(toggle=>toggle.setValue(remember).onChange(value=>{ remember=value; }));
    const engine = plugin.settings.speechEngine;
    const byokProfile = engine === 'byok-tts' ? getByokProfile(plugin.settings) : null;
    const localFile = ['system-tts','local-cosyvoice'].includes(engine);
    const note = !engine || engine === 'unconfigured'
      ? t('Choose a speech engine in settings before starting. Repeats reuse prepared audio.',
        '请先在设置中选择语音引擎。重复播放复用已准备的音频。')
      : localFile ? t('Repeats play the prepared local audio.', '重复时复用已生成的本机音频。')
      : engine === 'system'
      ? t('The system voice reads each pass. This does not call an online engine in the plugin.',
        '系统语音每遍由设备重新朗读，不调用插件的在线接口。')
      : engine === 'byok-tts' && !byokProfile
      ? t('Select a BYOK API profile in settings before starting. Repeats reuse prepared audio.',
        '请先在设置中选择 BYOK 接口配置。重复播放复用已准备的音频。')
      : engine === 'byok-tts' && isLocalByokProfile(byokProfile)
      ? t('Splitting new audio by sentence can increase requests to your local speech server. Repeats reuse the audio. Buffered parts without timestamps repeat as a whole.',
        '逐句合成可能增加对本机语音服务的请求次数。重复播放复用音频；已缓冲且没有时间戳的音频按小段重复。')
      : t(
      'Splitting new audio by sentence can increase online requests. Repeats reuse the audio. Buffered parts without timestamps repeat as a whole.',
      '逐句合成可能增加在线请求次数。重复播放复用音频；已缓冲且没有时间戳的音频按小段重复。');
    new Setting(root).setDesc(note)
      .addButton(button => button.setButtonText(t('Apply','应用')).setCta().onClick(() => {
        modal.close();
        if (current() !== owner) return;
        const choice = !remember ? '' : (['2','3','5','loop'].includes(mode) ? mode : 'off') + ':' + gap;
        if (choice !== (saved || '')) {
          plugin.settings.practicePreset=choice;
          void plugin.saveSettings().catch(()=>{ plugin.settings.practicePreset=saved; });
        }
        if (owner) {
          owner.configure({ mode, gap });
          setUnit(owner, owner.unit, owner.slice);
        } else plugin.nextPractice = mode === 'off' ? null : { mode, gap };
        refresh();
      }));
  };
  modal.open();
}

function practiceClock(p, zh, normal) {
  if (!p || p.mode === 'off') return normal;
  if (p.mode === 'selection' || p.mode === 'loop') return practiceLabel(p,zh);
  return (zh ? '原文' : 'Text: ') + normal;
}

// Use stable nodes throughout a gap so that a progress tick cannot steal focus.
function renderPracticeStrip(root, plugin, p, setIcon) {
  if (!root) return;
  if (!p || p.mode === 'off') {
    if (root.practiceRow) { root.practiceRow.hidden=true; root.practiceRow.owner=null; }
    return;
  }
  const zh = plugin.settings.settingsLanguage === 'chinese';
  const make = (parent,tag) => {
    if (parent.createEl) return parent.createEl(tag);
    const el=parent.ownerDocument.createElement(tag); parent.appendChild(el); return el;
  };
  let row=root.practiceRow;
  if (!row) {
    row=root.practiceRow=make(root,'div');
    row.className='cozy-practice-strip';
    const actions=root.querySelector?.('.cozy-mobile-actions');
    if (actions?.parentElement===root) root.insertBefore(row,actions);
    row.controls={};
    for (const id of ['prev','toggle','next','counter','skip','exit']) {
      const el=row.controls[id]=make(row,id==='counter'?'span':'button');
      if (id==='counter') continue;
      el.type='button'; el.className='clickable-icon';
      let pressed;
      el.addEventListener('pointerdown',()=>{pressed=row.owner;});
      el.addEventListener('click',event=>{
        const valid=!event.detail || !pressed || pressed===row.owner;
        pressed=null;
        if (valid && !row.hidden && !el.disabled) plugin.practiceAction(id,row.owner);
      });
    }
  }
  row.owner=p; row.hidden=false;
  const b=row.controls;
  const paint=(id,icon,en,cn,disabled=false)=>{
    const el=b[id],label=zh?cn:en;
    if (el.cozyIcon!==icon) { setIcon(el,icon); el.cozyIcon=icon; }
    el.setAttribute('aria-label',label); el.disabled=disabled;
  };
  const prev=plugin.practiceStep(-1), next=plugin.practiceStep(1);
  paint('prev','step-back',prev?'Previous sentence or part':'Previous audio unavailable',prev?'上一句或小段':'无可用的上一句音频',!prev);
  paint('next','step-forward','Next sentence or part','下一句或小段',!next);
  const paused=plugin.pauseRequested;
  paint('toggle',paused?'play':'pause',paused?'Resume':'Pause',paused?'继续':'暂停');
  paint('skip','fast-forward','Skip pause','跳过间隔',paused || !p.waiting);
  paint('exit','x','Exit shadowing','退出跟读');
  b.counter.textContent=p.mode==='selection' ? (zh?'第 '+p.selectionPass+' 遍':'Pass '+p.selectionPass)
    : p.pass+'/'+(p.mode==='loop'?'∞':p.mode);
}

module.exports = { beginPractice, practiceLabel, setUnit, missingSelection, showPractice, practiceScope, practiceClock, renderPracticeStrip };

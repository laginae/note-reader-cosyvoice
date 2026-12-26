'use strict';
const { Practice, practiceSentences } = require('@laginae/note-reader-core/practice');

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
  const part = practice.unit && !practice.binding?.hasCues && practice.multi;
  const unit = practice.waiting ? (zh ? '跟读间隔' : 'Gap') : part ? (zh ? '小段' : 'Part') : (zh ? '跟读' : 'Practice');
  return unit + ' ' + (practice.pass || 1) + '/' + (practice.mode === 'loop' ? '∞' : practice.mode);
}

function setUnit(practice, text) {
  if (!practice) return;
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
  let mode = initial?.mode || 'off', gap = initial?.gap ?? '1';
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
    const note = plugin.settings.speechEngine === 'system'
      ? t('The system voice reads each pass. This does not call an online engine in the plugin.',
        '系统语音每遍由设备重新朗读，不调用插件的在线接口。')
      : t(
      'Splitting new audio by sentence can increase online requests. Repeats reuse the audio. Buffered parts without timestamps repeat as a whole.',
      '逐句合成可能增加在线请求次数。重复播放复用音频；已缓冲且没有时间戳的音频按小段重复。');
    new Setting(root).setDesc(note)
      .addButton(button => button.setButtonText(t('Apply','应用')).setCta().onClick(() => {
        modal.close();
        if (current() !== owner) return;
        if (owner) {
          owner.configure({ mode, gap });
          setUnit(owner, owner.unit);
        } else plugin.nextPractice = mode === 'off' ? null : { mode, gap };
        refresh();
      }));
  };
  modal.open();
}

module.exports = { beginPractice, practiceLabel, setUnit, missingSelection, showPractice, practiceScope };

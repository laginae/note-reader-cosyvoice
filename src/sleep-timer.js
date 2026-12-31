'use strict';

const { SleepTimer: Timer, chapterEnd } = require('@laginae/note-reader-core/sleep-timer');

class SleepTimer extends Timer {
  paint(button, zh) {
    const label = this.label(zh);
    button.disabled = !this.current();
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-pressed', String(!!this.job));
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-description', button.disabled
      ? (zh ? '开始朗读后可用' : this.translate('Available during reading'))
      : this.job ? (zh ? '更改或取消定时' : this.translate('Change or cancel the timer'))
        : (zh ? '选择停止朗读的时间' : this.translate('Choose when to stop reading')));
    button.setAttribute('title', label);
  }

  open(button, zh) {
    const frame = this.current();
    if (!frame) return;
    const { Menu } = require('obsidian');
    const menu = new Menu();
    const id = frame.id;
    const add = (mode, label) => menu.addItem(item => {
      item.setTitle(label).setChecked(mode === this.job?.mode).onClick(() => {
        if (this.current()?.id !== id) return;
        if (mode) this.start(mode);
        else { this.cancel(); this.refresh(); }
      });
    });
    for (const [mode, title] of this.menuChoices(frame, zh)) add(mode, title);
    if (button) {
      const rect = button.getBoundingClientRect();
      menu.showAtPosition({ x: rect.left, y: rect.bottom });
    } else {
      // A command can run with both the toolbar and the sidebar closed.
      const win = globalThis.activeWindow || globalThis.window;
      menu.showAtPosition({ x: (win?.innerWidth || 0) / 2, y: (win?.innerHeight || 0) / 2 });
    }
  }
}

module.exports = { SleepTimer, chapterEnd };

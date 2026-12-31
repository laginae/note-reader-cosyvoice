'use strict';

function settingsHeading(container, Setting, title) {
  if (typeof Setting?.prototype?.setHeading !== 'function') {
    return container.createEl('h3', { cls: 'cozy-reader-settings-heading', text: title });
  }
  const heading = new Setting(container).setName(title).setHeading();
  heading.settingEl.classList.add('cozy-reader-settings-heading');
  return heading.settingEl;
}

module.exports = { settingsHeading };

'use strict';

const QUICK_SPEEDS = [1, 1.25, 1.5, 1.75, 2];
const ALL_SPEEDS = [0.5, 0.75, 1, 1.1, 1.2, 1.25, 1.3, 1.4, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3];

function addSpeedOptions(select) {
  for (const rate of ALL_SPEEDS) {
    const option = select.createEl('option', { text: rate + 'x' });
    option.value = String(rate);
  }
}

function showSpeed(select, speed) {
  const value = String(speed);
  if (select.value === value) return;
  // Preserve a rate chosen with a settings slider or a floating control.
  if (!ALL_SPEEDS.includes(speed)) {
    let custom = select.querySelector?.('[data-current-speed]');
    if (!custom) {
      custom = select.createEl('option');
      custom.setAttribute('data-current-speed', '');
    }
    custom.textContent = value + 'x';
    custom.value = value;
  }
  select.value = value;
}

function createSpeedMenu(parent, label, setIcon, onChange) {
  const wrap = parent.createDiv({ cls: 'cozy-speed-menu' });
  const value = wrap.createSpan();
  const icon = wrap.createSpan();
  setIcon(icon, 'chevron-down');
  const select = wrap.createEl('select');
  select.setAttribute('aria-label', label);
  addSpeedOptions(select);
  select.addEventListener('change', () => onChange(Number(select.value)));
  return speed => {
    const custom = !QUICK_SPEEDS.includes(speed);
    parent.setAttribute('data-custom-rate', String(custom));
    wrap.setAttribute('data-custom', String(custom));
    value.textContent = custom ? speed + 'x' : '';
    showSpeed(select, speed);
  };
}

module.exports = { QUICK_SPEEDS, ALL_SPEEDS, addSpeedOptions, showSpeed, createSpeedMenu };

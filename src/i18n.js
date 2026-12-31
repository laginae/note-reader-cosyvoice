'use strict';

const LANGUAGES = { english:'English', chinese:'中文', german:'Deutsch', french:'Français', russian:'Русский', korean:'한국어', japanese:'日本語', spanish:'Español', italian:'Italiano', portuguese:'Português' };
const ORDER = ['german','french','russian','korean','japanese','spanish','italian'];
const aliases = {
  'Voice reader controls':'Reader controls', 'Previous chunk':'Previous segment', 'Next chunk':'Next segment',
  'Reading progress':'Overall progress', 'Common voices for this model':'Suggested voices for this model',
  'Azure Speech secret':'Azure Speech API secret',
  'Seek backward 5 seconds':'Back 5s', 'Seek forward 5 seconds':'Forward 5s',
  'Move to previous reading chunk':'Previous segment', 'Move to next reading chunk':'Next segment',
  'Read selection aloud':'Read selection', 'Read from selection aloud':'Read from selection',
  'Resume reading (or press Space)':'Resume (Space)', 'Pause reading (or press Space)':'Pause (Space)',
};
function translate(language, english, chinese) {
  if (language === 'chinese') return chinese || english;
  if (language === 'english' || !language) return english;
  const key = Object.hasOwn(aliases, english) ? aliases[english] : english;
  if (language === 'portuguese') {
    const portuguese = require('./locales/pt.json');
    return Object.hasOwn(portuguese, key) ? portuguese[key] || english : english;
  }
  const index = ORDER.indexOf(language);
  if (index < 0) return english;
  const catalog = require('./locales/common.json');
  return Object.hasOwn(catalog, key) ? catalog[key][index] || english : english;
}
function translateFields(language, fields, counts = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => {
    if (typeof value !== 'string') return [key, value];
    const text = translate(language, value).replace(/\{(\w+)\}/g, (token, name) =>
      Object.hasOwn(counts, name) ? counts[name] : token);
    return [key, text];
  }));
}

function localizedSetting(Base, language) {
  const t = value => typeof value === 'string' ? translate(language,value) : value;
  const component = (value, methods) => {
    for (const [method,index] of methods) if (typeof value[method] === 'function') {
      const original = value[method];
      value[method] = function(...args) { args[index] = t(args[index]); return original.apply(this,args); };
    }
    return value;
  };
  return class extends Base {
    setName(value) {
      const label = t(value);
      if (this.settingEl?.dataset && typeof value === 'string' && value !== label) this.settingEl.dataset.searchName = value;
      return super.setName(label);
    }
    setDesc(value) { return super.setDesc(t(value)); }
    addDropdown(callback) { return super.addDropdown(value => callback(component(value,[['addOption',1]]))); }
    addButton(callback) { return super.addButton(value => callback(component(value,[['setButtonText',0],['setTooltip',0]]))); }
  };
}
module.exports = { LANGUAGES, ORDER, translate, translateFields, localizedSetting };

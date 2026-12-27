'use strict';
const {refreshPublic,catalogInfo}=require('./catalog-client');

function addCatalogSettings(root,plugin,Setting,refresh) {
  const zh=plugin.settings.settingsLanguage==='chinese';
  const current=()=>root.isConnected!==false && plugin.settings.speechEngine.startsWith('openrouter');
  const info=new Setting(root).setName(zh?'语音目录与留存策略':'Speech catalog and retention')
    .setDesc(catalogInfo(plugin.settings.openRouterModel,zh))
    .addButton(b=>b.setButtonText(zh?'刷新模型与音色':'Refresh catalog').onClick(async()=>{
      if(!current() || info.busy)return;
      info.busy=true;b.setDisabled?.(true);
      try {
        await refreshPublic();
        if(current())refresh();
      } catch {
        if(current())info.setDesc(zh?'刷新失败。已有选择未改变；严格筛选需重新刷新。':'Refresh failed. Selection unchanged. Strict filtering requires a fresh catalog.');
      } finally {info.busy=false;b.setDisabled?.(false);}
    }));
  new Setting(root).setName(zh?'严格筛选端点':'Strict endpoint filter')
    .setDesc(zh?'需手动刷新公开目录，1 小时内有效。只允许目录明确标记为不含安全留存的路由。刷新不带密钥或正文。'
      :'Manually refresh the public catalog (valid for one hour). Only listed routes without safety retention qualify. Refresh sends no key or document.')
    .addToggle(t=>t.setValue(plugin.settings.strictSpeechRoutes===true).onChange(async value=>{
      if(!current() || plugin.settings.strictSpeechRoutes===value)return;
      if(plugin.activeSession?.speechEngine==='openrouter-tts' || plugin.queue?.items?.length) await plugin.stopReading({silent:true,quiet:true});
      plugin.settings.strictSpeechRoutes=value===true;
      await plugin.saveSettings();
    }));
}
module.exports={addCatalogSettings};

'use strict';
// Local packaging only. Pass a verified sherpa-onnx 2.0.4 installation,
// two extracted fa-models directories and a new output directory.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const [site,english,chinese,output]=process.argv.slice(2).map(x=>path.resolve(x));
if (!output || process.platform!=='win32') throw Error('Expected: build.cjs <site-packages> <english-mfa-v3.1.0> <zh-aishell3-pinyin> <out>');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const compiler=path.join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.mkdirSync(output);
execFileSync(compiler,['/nologo','/optimize+','/platform:x64','/target:exe','/out:'+path.join(output,'CozyAlign.exe'),
  path.join(__dirname,'CozyAlign.cs')],{windowsHide:true,stdio:'inherit'});
const copy=(src,dest)=>fs.copyFileSync(src,path.join(output,dest),fs.constants.COPYFILE_EXCL);
for (const f of ['sherpa-onnx-c-api.dll','onnxruntime.dll']) copy(path.join(site,'sherpa_onnx/lib',f),f);
copy(path.join(site,'sherpa_onnx-2.0.4.dist-info/licenses/LICENSE'),'sherpa-LICENSE.txt');
for(const [name,src] of [['en',english],['zh',chinese]]) {
  fs.mkdirSync(path.join(output,name));
  for(const f of ['final.alimdl','lexicon.txt','phones.txt','tree','lda.mat','meta.json','README.md'])
    copy(path.join(src,f),name+'/'+f);
}
const files={};
for(const file of fs.readdirSync(output,{recursive:true}).sort()) {
  if (fs.statSync(path.join(output,file)).isFile()) files[file.replaceAll('\\','/')]=hash(fs.readFileSync(path.join(output,file)));
}
const manifest=JSON.stringify({format:1,files},null,2);
fs.writeFileSync(path.join(output,'package.json'),manifest,{flag:'wx'});
console.log('SHA256 (local plugin pin):',hash(manifest));

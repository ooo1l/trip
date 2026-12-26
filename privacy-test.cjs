// Dependency-free regression tests: synthetic data and mock OAuth/fetch/DOM/timers.
// Run: node privacy-test.cjs
'use strict';
const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const code=fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
const scope='https://www.googleapis.com/auth/spreadsheets.readonly';
class Element{
 constructor(){this.children=[];this.textContent='';this.value='';this.hidden=false;this.open=false;this.disabled=false;this.checked=false;this.classList={toggle(){}}}
 append(...els){this.children.push(...els)}
 replaceChildren(){this.children=[]}
 querySelector(){return null}
 showModal(){this.open=true}
 close(){this.open=false}
}
const names=['每日行程','交通攻略','机票与住宿','旅行账本','旅行准备'].map((n,i)=>'0'+(i+1)+' '+n);
const heads=[['日期','时间','行程'],['编号','日期','区间'],['类型','日期','名称/路线'],['项目'],['类别','事项']];
const fixture=title=>({properties:{title},sheets:names.map((n,i)=>({properties:{title:n},data:[{rowData:[{values:heads[i].map(formattedValue=>({formattedValue}))}]}]}))});
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve()};
(async()=>{
 const elements=new Map(), el=s=>{if(!elements.has(s))elements.set(s,new Element());return elements.get(s)};
 el('#data').textContent='null';
 const prompts=[],callbacks=[], pending=[], revokes=[], events={}, documentEvents={}, timers=new Map();let clock=1000000,seq=0,mode='ok';
 const legacy=new Map([['trip.v1.encrypted','SYNTHETIC_CIPHERTEXT']]);
 const document={querySelector:s=>s==='#gis'?null:el(s),createElement:()=>new Element(),head:new Element(),hidden:false,addEventListener:(n,f)=>documentEvents[n]=f};
 const google={accounts:{oauth2:{initTokenClient:o=>{callbacks.push(o);return{requestAccessToken:p=>prompts.push(p.prompt)}},revoke:(t,cb)=>{revokes.push(t);assert.equal(el('#title').textContent,'海边周末');cb({successful:true})}}}};
 const ctx={document,google,navigator:{onLine:true},location:{hash:'',pathname:'/trip/',search:''},history:{replaceState(){}},window:null,scrollTo(){},Date:class extends Date{static now(){return clock}},URLSearchParams,AbortController,
  setTimeout:(f,d)=>{timers.set(++seq,{f,at:clock+d});return seq},clearTimeout:id=>timers.delete(id),setInterval:()=>0,
  addEventListener:(n,f)=>events[n]=f,confirm:()=>true,
  localStorage:{getItem:k=>legacy.get(k)||null,removeItem:k=>legacy.delete(k),setItem:(k,v)=>{assert.equal(k,'trip.sheet.preference.v1');const p=JSON.parse(v);assert.deepEqual(Object.keys(p).sort(),['id','until']);legacy.set(k,v)}},
  fetch:async(url,o)=>{
   assert.equal(o.cache,'no-store');assert.equal(o.credentials,'omit');assert.equal(o.redirect,'error');
   const token=o.headers.Authorization.split(' ')[1];
   if(mode==='hold')return new Promise(r=>pending.push(r));
   if(mode==='network')throw Error('offline');
   return response(token,mode);
  }};
 ctx.window=ctx;
 const response=(t,m='ok')=>({ok:m==='ok',status:m==='403'?403:m==='401'?401:200,json:async()=>fixture('SYNTHETIC_'+t)});
 vm.createContext(ctx);vm.runInContext(code,ctx);
 function check(t){assert.equal(el('#title').textContent,t)}
 const advance=async ms=>{clock+=ms;for(const [id,t] of [...timers])if(t.at<=clock){timers.delete(id);t.f()}await flush()};
 const begin=()=>{el('#url').value='https://docs.google.com/spreadsheets/d/SYNTHETIC_SHEET_ID_12345/edit';el('#login').onclick();return callbacks.length-1};
 const grant=async(i,t,life=3600)=>{callbacks[i].callback({access_token:t,expires_in:life,scope});await flush()};
 check('海边周末');let a=begin();assert.equal(callbacks[a].scope,scope);assert.equal(prompts.at(-1),'');await grant(a,'A');check('SYNTHETIC_A');assert.equal(legacy.get('trip.v1.encrypted'),'SYNTHETIC_CIPHERTEXT');console.log('PASS initial read, scope unchanged, legacy ciphertext untouched');
 let b=begin();check('海边周末');callbacks[b].error_callback();await grant(a,'OLD_CALLBACK');check('海边周末');console.log('PASS account switch, cancelled login, stale OAuth callback');
 b=begin();callbacks[b].callback({access_token:'X',expires_in:3600,scope:'other'});await flush();check('海边周末');assert.equal(el('#sync').hidden,true);console.log('PASS rejected missing required scope');
 a=begin();await grant(a,'A');mode='hold';el('#sync').onclick();await flush();check('海边周末');assert.equal(pending.length,1);
 b=begin();mode='ok';await grant(b,'B');check('SYNTHETIC_B');pending.shift()(response('OLD_A'));await flush();check('SYNTHETIC_B');await grant(b,'DUPLICATE');check('SYNTHETIC_B');console.log('PASS delayed old response cannot overwrite newer session');
 mode='403';await el('#sync').onclick();check('海边周末');assert.match(el('#notice').textContent,/无表格访问权限/);assert.equal(el('#sync').hidden,true);console.log('PASS 403 lock');
 mode='ok';a=begin();await grant(a,'A');mode='401';await el('#sync').onclick();check('海边周末');assert.match(el('#notice').textContent,/过期/);console.log('PASS 401 lock');
 mode='ok';a=begin();await grant(a,'A',31);check('SYNTHETIC_A');await advance(1001);check('海边周末');console.log('PASS expiry timer');
 a=begin();await grant(a,'A');events.offline();check('海边周末');console.log('PASS offline lock');
 a=begin();await grant(a,'A');mode='network';await el('#sync').onclick();check('海边周末');assert.match(el('#notice').textContent,/无法确认/);console.log('PASS network failure');
 mode='ok';a=begin();await grant(a,'A');el('#disconnect').onclick();check('海边周末');assert.equal(revokes.length,0);console.log('PASS disconnect not revoke');
 a=begin();await grant(a,'A');el('#revoke').onclick();check('海边周末');assert.deepEqual(revokes,['A']);console.log('PASS explicit revoke clears session first');
 a=begin();await grant(a,'A');document.hidden=true;documentEvents.visibilitychange();check('海边周末');document.hidden=false;documentEvents.visibilitychange();await flush();check('SYNTHETIC_A');console.log('PASS foreground revalidation');
 events.pagehide();check('海边周末');assert.equal(el('#sync').hidden,true);console.log('PASS navigation lock');
 el('#clear').onclick();assert.equal(legacy.has('trip.v1.encrypted'),false);assert.ok(!code.includes("getElementById('unlock')")&&!code.includes("$('#unlock')"));console.log('PASS deliberate legacy deletion, no unlock path');
 const key='trip.sheet.preference.v1', id='SYNTHETIC_SHEET_ID_12345';
 assert.equal(legacy.has(key),false);mode='ok';
 el('#remember').checked=true;a=begin();assert.equal(legacy.has(key),false);
 await grant(a,'SECRET_ACCESS_TOKEN',31);assert.deepEqual(JSON.parse(legacy.get(key)),{id,until:clock+14*86400000});assert.ok(!legacy.get(key).includes('SECRET_ACCESS_TOKEN'));
 await advance(1001);check('海边周末');assert.equal(el('#reconnect').hidden,false);
 el('#reconnect').onclick();assert.equal(prompts.at(-1),'');await grant(callbacks.length-1,'NEXT');check('SYNTHETIC_NEXT');
 el('#switch').onclick();assert.equal(prompts.at(-1),'select_account');check('海边周末');await grant(callbacks.length-1,'SWITCH');check('SYNTHETIC_SWITCH');
 events.pagehide();events.pageshow({persisted:true});assert.match(el('#url').value,new RegExp(id));assert.equal(el('#sync').hidden,true);check('海边周末');
 clock+=15*86400000;events.pageshow({persisted:true});assert.equal(legacy.has(key),false);assert.equal(el('#url').value,'');
 el('#remember').checked=true;a=begin();await grant(a,'A');el('#disconnect').onclick();assert.equal(legacy.has(key),false);
 el('#remember').checked=true;a=begin();await grant(a,'A');el('#revoke').onclick();assert.equal(legacy.has(key),false);
 el('#remember').checked=true;a=begin();await grant(a,'A');el('#remember').checked=false;el('#remember').onchange();assert.equal(legacy.has(key),false);
 console.log('PASS opt-in link, expiry, one-click reconnect, explicit account switch, history restore, preference TTL, forget on disconnect/revoke/uncheck');
 console.log('All privacy and reconnect regression groups passed (mocked environment).');
})().catch(e=>{console.error(e);process.exitCode=1});


'use strict';
const $=s=>document.querySelector(s), dialog=$('dialog');
const embedded=JSON.parse($('#data').textContent);
const labels=['行程','交通','机酒','账本','准备'];
const demo={title:'海边周末',tabs:[
[['日期','时间','行程','状态','导航','备注'],['6/1','09:00','沿海步道散步','计划','','从灯塔出发，沿海岸走到渔港。'],['6/1','12:00','渔港午餐','已预约'],['6/1','17:20','海边看日落','计划'],['6/2','10:00','老街咖啡馆','计划']],
[['编号','日期','区间','车次'],['T01','6/1','市区 → 海岸','观光线']],
[['类型','日期','名称/路线'],['住宿','6/1','海岸客栈']],
[['项目','预算'],['交通','2,000 JPY']],[['类别','事项','状态'],['摄影','相机充电','待准备']]]};
let book=embedded||demo, tab=0, day='', token='', expires=0, config=null;
let generation=0, request=null, expiryTimer=null, source=embedded?'embedded':'demo', revoking=false, resumeSelection=null;
const prefKey='trip.sheet.preference.v1', prefLife=14*24*60*60*1000;
const sheetId=/^[A-Za-z0-9_-]{20,120}$/;
let remembered=null;
const legacyStorage='trip.v1.encrypted', scope='https://www.googleapis.com/auth/spreadsheets.readonly';
const client='690372501838-pb6tp2f70fp9dqb1k10745hve5fdf1ro.apps.googleusercontent.com';
function add(parent,tag,str,cls=''){
 const el=document.createElement(tag);el.className=cls;el.textContent=str;parent.append(el);return el
}
function select(i){tab=i;$('#query').value='';render();scrollTo(0,0)}
labels.forEach((name,i)=>{
 const b=add($('nav'),'button','');add(b,'span',['◷','⇄','✈','▤','☑'][i]);b.append(name);b.onclick=()=>select(i);
});
function render(){
 const [head,...rows]=book.tabs[tab], days=$('#days'), cards=$('#cards'), q=$('#query').value.trim().toLowerCase();
 const dates=[...new Set(book.tabs[0].slice(1).map(r=>r[0]).filter(Boolean))];
 if(!dates.includes(day))day=dates[0];
 $('#source').textContent=source==='demo'?'示例行程 · 点击右上角连接表格':source==='sheets'?'GOOGLE SHEETS  /  只读':'私人副本  /  当前会话';
 $('#title').textContent=book.title;
 $('#info').textContent=dates.length+' 天 · '+(book.tabs[0].length-1)+' 项行程'+(book.time?' · '+new Date(book.time).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+' 更新':'');
 $('#sync').hidden=!token;
 $('#reconnect').hidden=!!token||!sheetLinkId();
 $('#switch').disabled=revoking;
 $('#sync').disabled=!!request;
 if($('#revoke'))$('#revoke').disabled=revoking||!token;
 if($('#login'))$('#login').disabled=revoking;
 [...$('nav').children].forEach((b,i)=>b.classList.toggle('active',i===tab));
 days.replaceChildren();cards.replaceChildren();
 if(!tab)dates.forEach((d,i)=>{
  const b=add(days,'button','D'+(i+1),!q&&day===d?'active':'');add(b,'b',d);
  b.onclick=()=>{day=d;select(0)};
 });
 const active=days.querySelector('.active');if(active)days.scrollLeft=active.offsetLeft-days.offsetLeft-days.clientWidth/2+34;
 const list=rows.filter(r=>q?r.join(' ').toLowerCase().includes(q):tab||r[0]===day);
 $('#section').textContent=(q?'搜索结果':tab?['','交通攻略','机票与住宿','旅行账本','旅行准备'][tab]:'当天安排')+' · '+list.length;
 if(!list.length)add(cards,'p','暂无匹配记录');
 for(const row of list){
  const card=add(cards,'article',''),line=add(card,'div','','line'),t=[2,2,2,0,1][tab],s=head.indexOf('状态');
  add(line,'b',[[q&&row[0],row[1]],[row[0],row[1]],[row[0],row[1]],['JPY'],[row[0]]][tab].filter(Boolean).join('  /  '));
  if(row[s])add(line,'em',row[s],/待|未/.test(row[s])?'pending':'');
  add(card,'h3',row[t]||'未命名');
  row.forEach((v,i)=>{
   if(v==null||v===''||i<=t||i===s)return;
   const content=String(v), re=/https:\/\/[^\s，；、）]+/g, links=content.match(re);
   const rest=content.replace(re,'').trim();
   if(rest)add(card,'p',(head[i]==='备注'?'':head[i]+' · ')+rest);
   links?.forEach((url,j)=>{const a=add(card,'a',head[i]+(links.length>1?' '+(j+1):'')+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer'});
   if(head[i]==='交通编号'){
    const trip=book.tabs[1].slice(1).filter(r=>content.includes(r[0]));
    for(const r of trip){const b=add(card,'button',r[3]+' · '+r[4]+' →');b.onclick=()=>{select(1);$('#query').value=r[0];render()}}
   }
  });
 }
}
$('#query').oninput=render;
$('#settings').onclick=()=>{dialog.showModal();prepare()};
function sheetLinkId(){
 const match=/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,120})(?:[/?#]|$)/.exec($('#url').value.trim());
 return match?.[1]||null;
}
function fillLink(id){$('#url').value=id?'https://docs.google.com/spreadsheets/d/'+id+'/edit':''}
function forgetLink(){
 remembered=null;$('#remember').checked=false;$('#prefstatus').textContent='';if(config)config.remember=false;
 try{localStorage.removeItem(prefKey)}catch{$('#prefstatus').textContent='无法删除浏览器保存的链接，请在浏览器设置中清除站点数据。'}
}
function restoreLink(){
 try{
  const p=JSON.parse(localStorage.getItem(prefKey)||'null');
  if(p&&sheetId.test(p.id)&&Number.isFinite(p.until)&&p.until>Date.now()&&p.until<=Date.now()+prefLife){
   remembered=p.id;$('#remember').checked=true;fillLink(p.id);
  }else if(p)forgetLink();
 }catch{forgetLink()}
}
function saveLink(id){
 if(!$('#remember').checked)return;
 try{localStorage.setItem(prefKey,JSON.stringify({id,until:Date.now()+prefLife}));remembered=id;$('#prefstatus').textContent='已在此设备记住表格链接（14 天，从最近一次成功连接起）。'}
 catch{$('#prefstatus').textContent='浏览器无法保存链接；本次连接仍可使用。'}
}
$('#remember').onchange=()=>{if(!$('#remember').checked){forgetLink();$('#prefstatus').textContent='不再记住表格链接。'}else if(config&&source==='sheets'){config.remember=true;saveLink(config.id);config.saved=true}};
$('#url').oninput=()=>{if(remembered&&sheetLinkId()!==remembered)forgetLink();render()};
$('#reconnect').onclick=()=>{dialog.showModal();prepare();login('')};
function validate(b){
 if(!b?.title||b.tabs?.length!==5||!b.tabs.every((t,i)=>Array.isArray(t)&&t.every(Array.isArray)&&t[0]?.[[2,2,2,0,1][i]]===['行程','区间','名称/路线','项目','事项'][i]))throw Error('请检查五个工作表及表头');
 return b;
}
// Every new authorization/import/lock retires all earlier async callbacks.
function clearView(){
 book=demo;source='demo';tab=0;day='';$('#query').value='';
}
function lock(message='',clearInput=true){
 generation++;
 const old=request;request=null;if(old)old.controller.abort();
 clearTimeout(expiryTimer);expiryTimer=null;
 token='';expires=0;config=null;resumeSelection=null;clearView();
 if(clearInput){fillLink('');$('#file').value=''}
 $('#notice').textContent=message;$('#error').textContent=message;
 render();return generation;
}
function legacyStatus(){
 try{
  $('#legacy').textContent=localStorage.getItem(legacyStorage)?
   '检测到旧版加密副本。为防止跨账号读取，本版本不再解锁或更新它；可自行清除。':
   '没有旧版加密副本。';
 }catch{$('#legacy').textContent='浏览器不允许访问本地存储。'}
}
$('#file').onchange=async e=>{
 if(revoking)return;
 const file=e.target.files?.[0];if(!file)return;
 const g=lock('正在读取本机文件…');
 try{
  const html=await file.text();
  const data=validate(JSON.parse(html.split('<script id="data" type="application/json">')[1].split('</script>')[0]));
  if(g!==generation)return;
  book=data;source='import';select(0);if(dialog.open)dialog.close();
  $('#error').textContent='';$('#notice').textContent='已导入，仅当前页面内存显示；不会保存本机副本。';
 }catch{if(g===generation)lock('导入失败，请选择 Trip 私人版 HTML')}
};
$('#disconnect').onclick=()=>{forgetLink();lock('已断开并清除当前会话及记住的表格链接。Google 账号授权未撤销。')};
$('#revoke').onclick=()=>{
 if(!token||revoking||!confirm('撤销 Trip 的 Google 授权？这不会修改表格共享权限。'))return;
 const auth=token;revoking=true;forgetLink();const g=lock('已清除当前会话，正在撤销 Google 授权…');
 let settled=false;const timer=setTimeout(()=>finish('当前会话已清除，撤销超时；请在 Google 账号设置核实。'),15000);
 const finish=message=>{
  if(settled)return;settled=true;clearTimeout(timer);revoking=false;
  if(g===generation){$('#notice').textContent=$('#error').textContent=message;render()}
  else render();
 };
 try{
  google.accounts.oauth2.revoke(auth,r=>finish(r?.successful===true?
   '已撤销 Trip 的 Google 授权。':'当前会话已清除，撤销未确认；请在 Google 账号的第三方访问设置核实。'));
 }catch{finish('当前会话已清除，撤销失败；请在 Google 账号设置核实。')}
};
$('#clear').onclick=()=>{
 if(!confirm('永久删除此设备旧版加密副本？原 Google 表格和本机导入文件不会改变。'))return;
 lock('已断开当前会话。');
 try{localStorage.removeItem(legacyStorage);legacyStatus();$('#notice').textContent='已清除旧版加密副本。'}
 catch{$('#error').textContent='当前会话已清除，但无法删除浏览器本地副本。'}
};
function active(g){return g===generation&&!!token&&Date.now()<expires}
function relock(message){
 const id=config?.id||sheetLinkId();
 lock(message);
 if(id){fillLink(id);render()}
}
function expired(){
 if(token&&Date.now()>=expires){relock('授权已过期，私人内容已清除；点击重新连接即可。');return true}
 return false;
}
async function sync(){
 if(expired()||!token||request)return;
 if(!navigator.onLine){relock('当前离线，已锁定 Google Sheets 私人内容；联网后重新连接。');return}
 const g=generation, auth=token, settings=config;
 const controller=new AbortController(), current={controller};request=current;
 // Hide prior data while rechecking access to the current sheet.
 if(source==='sheets')resumeSelection={tab,day,query:$('#query').value};
 clearView();render();$('#notice').textContent='正在验证表格访问权限并同步…';
 const timeout=setTimeout(()=>controller.abort(),20000);
 try{
  const params=new URLSearchParams({fields:'properties(title),sheets(properties(title),data(rowData(values(formattedValue,hyperlink))))'});
  const names=['每日行程','交通攻略','机票与住宿','旅行账本','旅行准备'].map((n,i)=>'0'+(i+1)+' '+n);
  names.forEach((n,i)=>params.append('ranges',"'"+n+"'!A1:"+ "GIHGD"[i]));
  const res=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+settings.id+'?'+params,{headers:{Authorization:'Bearer '+auth},cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal});
  if(g!==generation)return;
  if(controller.signal.aborted){relock('同步超时，私人内容已锁定。');return}
  if(!active(g)){expired();return}
  if(!res.ok){relock(res.status===401?'授权已过期，私人内容已清除，请重新连接。':res.status===403?'无表格访问权限，私人内容已清除。':'暂时无法读取表格（'+res.status+'），私人内容已锁定。');return}
  const data=await res.json();
  if(g!==generation)return;
  if(controller.signal.aborted){relock('同步超时，私人内容已锁定。');return}
  if(!active(g)){expired();return}
  const tabs=names.map(n=>data.sheets.find(s=>s.properties.title===n).data[0].rowData.map(r=>(r.values||[]).map((v,i)=>i>=3&&v.hyperlink?.startsWith('https://')?(['导航','官方链接'].includes(v.formattedValue)?'':(v.formattedValue||'')+' ')+v.hyperlink:v.formattedValue||'')).filter(r=>r.some(Boolean)));
  const next=validate({tabs,title:data.properties.title,time:Date.now()});
  if(!active(g)){expired();return}
  if(document.hidden)return;
  book=next;source='sheets';fillLink(settings.id);if(settings.remember&&!settings.saved){saveLink(settings.id);settings.saved=true}
  if(resumeSelection){({tab,day}=resumeSelection);$('#query').value=resumeSelection.query;resumeSelection=null}
  $('#notice').textContent=$('#error').textContent='';
  if(dialog.open)dialog.close();render();
 }catch{
  if(g===generation)relock('无法确认表格访问权限（网络、超时或表结构异常），私人内容已锁定。请重新连接。');
 }finally{
  clearTimeout(timeout);
  if(request===current){request=null;render()}
 }
}
function prepare(){
 if(window.google?.accounts||document.querySelector('#gis')||!navigator.onLine)return;
 const script=document.createElement('script');script.id='gis';script.src='https://accounts.google.com/gsi/client';script.onerror=()=>script.remove();document.head.append(script);
}
$('#url').onfocus=prepare;
function openSheetLink(){
 const match=/^#sheet=([A-Za-z0-9_-]{20,120})$/.exec(location.hash);
 if(!match)return;
 history.replaceState(null,'',location.pathname+location.search);
 lock('请授权读取指定表格。');
 if(remembered!==match[1])forgetLink();
 fillLink(match[1]);render();
 if(!dialog.open)dialog.showModal();
 prepare();
}
if(!embedded){
 restoreLink();
 openSheetLink();
 window.addEventListener('hashchange',openSheetLink);
}
function login(prompt){
 if(revoking)return;
 const id=sheetLinkId(),err=$('#error');
 const g=lock('已锁定旧会话，请完成新的 Google 授权。',false);$('#file').value='';
 if(!id){err.textContent='请填写有效的 Google 表格链接';return}
 if(!navigator.onLine){err.textContent='请联网后重新授权';return}
 if(!window.google?.accounts){prepare();err.textContent='正在加载 Google 登录，请联网后再点一次。';return}
 const remember=$('#remember').checked;let received=false;
 try{
  google.accounts.oauth2.initTokenClient({client_id:client,scope,include_granted_scopes:false,
   callback:r=>{
    if(g!==generation||received)return;received=true;
    const life=Number(r?.expires_in)*1000-30000;
    if(!r?.access_token||r.error||!Number.isFinite(life)||life<=0||
     !String(r.scope||'').split(/\s+/).includes(scope)){
     relock('未取得有效的只读授权，私人内容保持锁定。');return
    }
    token=r.access_token;config={id,remember};expires=Date.now()+life;
    expiryTimer=setTimeout(()=>{if(g===generation)expired()},life);
    sync();
   },
   error_callback:()=>{if(g===generation&&!received){received=true;relock('Google 登录未完成，私人内容保持锁定。')}}
  }).requestAccessToken({prompt});
 }catch{if(g===generation)relock('无法启动 Google 授权，私人内容保持锁定。')}
}
$('#login').onclick=()=>login('');
$('#switch').onclick=()=>login('select_account');
$('#sync').onclick=()=>sync();
function refresh(){
 if(expired()||!token||document.hidden)return;
 sync();
}
setInterval(refresh,60000);
document.addEventListener('visibilitychange',()=>{
 if(expired()||!token)return;
 if(document.hidden){if(source==='sheets')resumeSelection={tab,day,query:$('#query').value};clearView();render()}
 else {if(request){const old=request;request=null;old.controller.abort();generation++;const g=generation;clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>{if(g===generation)expired()},Math.max(0,expires-Date.now()));}refresh()}
});
window.addEventListener('online',refresh);
window.addEventListener('offline',()=>{if(token||request)relock('当前离线，已锁定 Google Sheets 私人内容；联网后重新连接。')});
window.addEventListener('pagehide',()=>{if(!embedded)lock()});
window.addEventListener('pageshow',e=>{if(e.persisted&&!embedded){lock('页面已恢复，请重新连接。');restoreLink();render()}});
if(embedded){
 $('#online').remove();$('#settings').textContent='关于副本';$('#ready').textContent='私人静态快照，包含行程和预订信息。请勿上传至公开仓库。可在 Trip 网站导入本文件。';
}else{
 legacyStatus();
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>$('#ready').textContent='应用外壳可离线打开；私人 Google Sheets 数据需要联网授权，不保存持久副本。').catch(()=>$('#ready').textContent='离线安装失败，请联网刷新');
 else $('#ready').textContent='当前环境不支持离线安装';
}
render();


'use strict';
const $=s=>document.querySelector(s), dialog=$('dialog');
const embedded=JSON.parse($('#data').textContent);
const labels=['行程','交通','机酒','账本','准备'];
const demo={title:'海边周末',tabs:[
[['日期','时间','行程','状态','导航','备注'],['6/1','09:00','沿海步道散步','计划','','从灯塔出发，沿海岸走到渔港。'],['6/1','12:00','渔港午餐','已预约'],['6/1','17:20','海边看日落','计划'],['6/2','10:00','老街咖啡馆','计划']],
[['编号','日期','区间','车次'],['T01','6/1','市区 → 海岸','观光线']],
[['类型','日期','名称/路线'],['住宿','6/1','海岸客栈']],
[['项目','预算'],['交通','2,000 JPY']],[['类别','事项','状态'],['摄影','相机充电','待准备']]]};
let book=embedded||demo, tab=0, day='', token='', expires=0, busy=false, key, salt, config;
const storage='trip.v1.encrypted';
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
 $('#source').textContent=book===demo?'示例行程 · 点击右上角连接表格':token?'GOOGLE SHEETS  /  只读':'私人副本  /  本机';
 $('#title').textContent=book.title;
 $('#info').textContent=dates.length+' 天 · '+(book.tabs[0].length-1)+' 项行程'+(book.time?' · '+new Date(book.time).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+' 更新':'');
 $('#sync').hidden=!config;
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
$('#settings').onclick=()=>dialog.showModal();
function validate(b){
 if(!b?.title||b.tabs?.length!==5||!b.tabs.every((t,i)=>Array.isArray(t)&&t.every(Array.isArray)&&t[0]?.[[2,2,2,0,1][i]]===['行程','区间','名称/路线','项目','事项'][i]))throw Error('请检查五个工作表及表头');
 return b;
}
$('#file').onchange=async e=>{
 try{
 const html=await e.target.files[0].text();
 const data=validate(JSON.parse(html.split('<script id="data" type="application/json">')[1].split('</script>')[0]));
 if(busy)throw Error();
 token='';config=key=null;book=data;day='';select(0);dialog.close();$('#notice').textContent='已导入私人副本，可在数据与离线中加密保存。';
 }catch{$('#error').textContent='导入失败，请选择 Trip 私人版 HTML 并等待同步结束'}
};
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
async function derive(pass,s){
 const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:new Uint8Array(s)},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function persist(){
 const iv=bytes(12),payload=new TextEncoder().encode(JSON.stringify({book,config}));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,payload);
 localStorage.setItem(storage,JSON.stringify({salt,iv:[...iv],data:[...new Uint8Array(cipher)]}));
}
$('#save').onclick=async()=>{
 try{
 const pass=$('#pass').value;
 if(pass.length<8||book===demo||busy)throw Error();
 if(localStorage.getItem(storage)&&!confirm('覆盖原离线副本？'))return;
 salt=[...bytes(16)];key=await derive(pass,salt);await persist();$('#pass').value='';$('#result').textContent='已加密保存，下次打开可用密码解锁。';
 }catch{key=null;$('#result').textContent='请先加载私人行程，等待同步完成，使用至少 8 位密码并允许本地存储。'}
};
$('#unlock').onclick=async()=>{
 try{
 if(busy)return;
 const c=JSON.parse(localStorage.getItem(storage)),k=await derive($('#pass').value,c.salt);
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(c.iv)},k,new Uint8Array(c.data));
 const saved=JSON.parse(new TextDecoder().decode(raw));
 book=validate(saved.book);key=k;salt=c.salt;config=saved.config;token='';day='';
 $('#pass').value='';$('#url').value=config?.url||'';
 select(0);dialog.close();$('#notice').textContent=config?'已解锁，点击同步重新授权。':'已解锁本机副本';
 }catch{$('#result').textContent='密码错误或没有可用副本'}
};
$('#clear').onclick=()=>{if(confirm('清除本机保存的副本并退出？')){localStorage.removeItem(storage);location.reload()}};
async function sync(auth=token,settings=config,until=expires){
 if(busy||!auth)return;
 if(Date.now()>=until){token='';render();$('#notice').textContent='授权已过期，请点击同步重新连接。';return}
 busy=true;$('#sync').disabled=true;
 try{
 const id=settings.url.match(/\/d\/([\w-]+)/)[1];
 const params=new URLSearchParams({fields:'properties(title),sheets(properties(title),data(rowData(values(formattedValue,hyperlink))))'});
 const names=['每日行程','交通攻略','机票与住宿','旅行账本','旅行准备'].map((n,i)=>'0'+(i+1)+' '+n);
 names.forEach((n,i)=>params.append('ranges',"'"+n+"'!A1:"+ "GIHGD"[i]));
 const res=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+id+'?'+params,{headers:{Authorization:'Bearer '+auth},cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(res.status===401){token='';throw Error('授权过期，请重新连接')}
 if(!res.ok)throw Error('读取失败 '+res.status+'，请检查账号权限、Sheets API 和工作表名称');
 const data=await res.json();
 const tabs=names.map(n=>data.sheets.find(s=>s.properties.title===n).data[0].rowData.map(r=>(r.values||[]).map((v,i)=>i>=3&&v.hyperlink?.startsWith('https://')?(['导航','官方链接'].includes(v.formattedValue)?'':(v.formattedValue||'')+' ')+v.hyperlink:v.formattedValue||'')).filter(r=>r.some(Boolean)));
 const next=validate({tabs,title:data.properties.title,time:Date.now()});
 if(config?.url!==settings.url){key=null;day=''}
 book=next;config=settings;expires=until;token=auth;
 $('#notice').textContent=$('#error').textContent='';dialog.close();render();
 if(key)try{await persist()}catch{key=null;$('#notice').textContent='同步成功，离线副本更新失败'}
 }catch(e){$('#notice').textContent=$('#error').textContent=e.message+'。保留上次内容。';render()}
 finally{busy=false;$('#sync').disabled=false}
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
 $('#url').value='https://docs.google.com/spreadsheets/d/'+match[1]+'/edit';
 if(!dialog.open)dialog.showModal();
 prepare();
}
if(!embedded && typeof location!=='undefined'){
 openSheetLink();
 window.addEventListener('hashchange',openSheetLink);
}
$('#login').onclick=()=>{
 const client='690372501838-pb6tp2f70fp9dqb1k10745hve5fdf1ro.apps.googleusercontent.com',url=$('#url').value.trim(),err=$('#error');
 if(!/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/.test(url)||!/^[-\w]+\.apps\.googleusercontent\.com$/.test(client)){err.textContent='请填写有效的 Google 表格链接';return}
 if(!window.google?.accounts){prepare();err.textContent='正在加载 Google 登录，请联网后再点一次。';return}
 err.textContent='等待 Google 授权…';
 google.accounts.oauth2.initTokenClient({client_id:client,scope:'https://www.googleapis.com/auth/spreadsheets.readonly',include_granted_scopes:false,
 callback:r=>{if(r.access_token)sync(r.access_token,{client,url},Date.now()+1000*r.expires_in-30000);else err.textContent='未授权'},
 error_callback:()=>err.textContent='请允许登录弹窗并完成授权'}).requestAccessToken();
};
$('#sync').onclick=()=>{if(token)sync();else{prepare();dialog.showModal()}};
function refresh(){if(token&&!document.hidden&&navigator.onLine)sync()}
setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);window.addEventListener('online',refresh);
window.addEventListener('offline',()=>$('#notice').textContent='当前离线 · 显示上次读取的内容');
if(embedded){
 $('#online').remove();$('#settings').textContent='关于副本';$('#ready').textContent='私人静态快照，包含行程和预订信息。请勿上传至公开仓库。可在 Trip 网站导入本文件。';
}else{
 try{if(localStorage.getItem(storage)){$('#notice').textContent='有加密行程待解锁';dialog.showModal()}}catch{}
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>$('#ready').textContent='应用已可离线打开。私人数据需单独加密保存。').catch(()=>$('#ready').textContent='离线安装失败，请联网刷新');
 else $('#ready').textContent='当前环境不支持离线安装';
}
render();

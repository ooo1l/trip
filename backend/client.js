'use strict';
const $=s=>document.querySelector(s), dialog=$('dialog');
const labels=['行程','交通','机酒','账本','准备'];
const demo={title:'海边周末',tabs:[
[['日期','时间','行程','状态','导航','备注'],['6/1','09:00','沿海步道散步','计划','','从灯塔出发，沿海岸走到渔港。'],['6/1','12:00','渔港午餐','已预约'],['6/1','17:20','海边看日落','计划'],['6/2','10:00','老街咖啡馆','计划']],
[['编号','日期','区间','车次'],['T01','6/1','市区 → 海岸','观光线']],
[['类型','日期','名称/路线'],['住宿','6/1','海岸客栈']],
[['项目','预算'],['交通','2,000 JPY']],[['类别','事项','状态'],['摄影','相机充电','待准备']]]};
let book=demo, tab=0, day='', source='demo', generation=0, request=null, signedIn=false, busy=false, stopped=false;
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
 $('#source').textContent=source==='demo'?'示例行程 · 点击右上角登录':source==='sheets'?'GOOGLE SHEETS  /  只读':'私人副本  /  当前会话';
 $('#title').textContent=book.title;
 $('#info').textContent=dates.length+' 天 · '+(book.tabs[0].length-1)+' 项行程'+(book.time?' · '+new Date(book.time).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+' 更新':'');
 $('#sync').hidden=!signedIn;
 $('#sync').disabled=!!request||busy;
 $('#login').disabled=busy;
 $('#logout').disabled=busy;
 $('#revoke').disabled=busy||!signedIn;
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
function clear(message=''){
 generation++;if(request)request.abort();request=null;
 book=demo;source='demo';tab=0;day='';$('#query').value='';
 $('#notice').textContent=$('#error').textContent=message;render();
}
function validate(b){return b&&typeof b.title==='string'&&b.tabs?.length===5&&b.tabs.every((t,i)=>Array.isArray(t)&&t.every(Array.isArray)&&t[0]?.[[2,2,2,0,1][i]]===['行程','区间','名称/路线','项目','事项'][i])}
async function sync(){
 if(stopped||busy||document.hidden||request||!navigator.onLine)return;
 const prev=source==='sheets'?{tab,day,query:$('#query').value}:null;
 clear('正在验证权限并同步…');const g=generation,controller=new AbortController();request=controller;render();
 const timer=setTimeout(()=>controller.abort(),65000);
 try{
  const r=await fetch('/api/book',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
  if(g!==generation||document.hidden||controller.signal.aborted)return;
  if(r.status===401||r.status===403){signedIn=false;stopped=true;clear(r.status===403?'未获表格访问权限，请重新授权。':'请授权 Google 账号以读取私人行程。');return}
  if(!r.ok)throw Error('temporary');
  const data=await r.json();if(g!==generation||document.hidden||controller.signal.aborted)return;
  if(!validate(data.book)||!Number.isFinite(data.sessionUntil)||data.sessionUntil<=Date.now())throw Error('invalid');
  signedIn=true;book=data.book;source='sheets';
  if(prev){tab=prev.tab;day=prev.day;$('#query').value=prev.query}
  $('#notice').textContent=$('#error').textContent='';render();
 }catch{if(g===generation)clear('暂时无法确认权限，私人行程已锁定。联网后将重试。')}
 finally{clearTimeout(timer);if(request===controller){request=null;render()}}
}
async function end(revoke){
 if(busy)return;
 if(revoke&&!confirm('撤销 Trip 的 Google 授权？不会修改表格共享权限。'))return;
 busy=true;stopped=true;signedIn=false;clear('正在退出…');
 try{
  const r=await fetch(revoke?'/api/revoke':'/api/logout',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(65000)});
  clear(r.ok?(revoke?'已撤销 Google 授权。':'已退出并清除会话。'):'未确认服务器退出或撤销；私人显示已锁定，请联网后重试或到 Google 账号设置撤销。');
 }catch{clear('未确认服务器退出；私人显示已锁定，请联网后重试。')}
 finally{busy=false;render()}
}
$('#authform').onsubmit=()=>{stopped=true;clear('正在跳转 Google 授权…')};
$('#logout').onclick=()=>end(false);
$('#revoke').onclick=()=>end(true);
$('#sync').onclick=sync;
window.addEventListener('offline',()=>clear('当前离线，私人行程已锁定。'));
window.addEventListener('online',sync);
window.addEventListener('pagehide',()=>clear());
window.addEventListener('pageshow',e=>{if(e.persisted){clear();sync()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else sync()});
setInterval(sync,60000);
const auth=new URLSearchParams(location.search).get('auth');
if(auth){history.replaceState(null,'',location.pathname);stopped=true;clear(auth==='denied'?'账号未获授权或无表格权限。':'Google 授权未完成，请重试。');dialog.showModal()}
else{render();sync()}

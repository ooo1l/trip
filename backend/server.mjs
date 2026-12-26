import { createServer } from 'node:http';
import { randomBytes, createHash, createCipheriv, createDecipheriv, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

export const SHEETS='https://www.googleapis.com/auth/spreadsheets.readonly';
const EMAIL='https://www.googleapis.com/auth/userinfo.email';
const SESSION='__Host-trip_session', STATE='__Host-trip_state';
const DAY=86400000, SESSION_TTL=6*DAY, STATE_TTL=10*60000;
const secret=()=>randomBytes(32).toString('base64url');
const hash=s=>createHash('sha256').update(s).digest('base64url');
const safe=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const valid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
const scopeSet=s=>new Set(String(s||'').split(/\s+/).filter(Boolean));
const allowedScopes=s=>{const a=scopeSet(s);return a.has(SHEETS)&&a.has('openid')&&(a.has(EMAIL)||a.has('email'))&&[...a].every(x=>[SHEETS,'openid',EMAIL,'email'].includes(x))};
const defaultRoot=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export function configuration(env){
 const origin=String(env.TRIP_ORIGIN||'').replace(/\/$/,'');
 if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin))throw Error('TRIP_ORIGIN must be the exact HTTPS origin');
 const key=Buffer.from(env.TRIP_ENCRYPTION_KEY||'','base64');
 if(key.length!==32)throw Error('TRIP_ENCRYPTION_KEY must be 32 random bytes (base64)');
 const clientId=String(env.GOOGLE_CLIENT_ID||''),clientSecret=String(env.GOOGLE_CLIENT_SECRET||''),owner=String(env.TRIP_OWNER_EMAIL||'').trim().toLowerCase(),sheet=String(env.TRIP_SHEET_ID||'');
 if(!clientId.endsWith('.apps.googleusercontent.com')||!clientSecret||!/^\S+@\S+\.\S+$/.test(owner)||!(/^[A-Za-z0-9_-]{20,120}$/.test(sheet)))throw Error('Missing/invalid OAuth client, owner or sheet configuration');
 return {origin,key,clientId,clientSecret,owner,sheet};
}
function seal(key,tag,value){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(tag));
 const body=Buffer.concat([c.update(JSON.stringify(value)),c.final()]);
 return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64');
}
function unseal(key,tag,encoded){
 const b=Buffer.from(encoded,'base64'),d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
 d.setAAD(Buffer.from(tag));d.setAuthTag(b.subarray(12,28));
 return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]));
}
function cookies(req){
 const map=new Map();
 for(const item of String(req.headers.cookie||'').split(';')){
  const i=item.indexOf('=');if(i<0)continue;
  const k=item.slice(0,i).trim(),v=item.slice(i+1).trim();
  // Reject duplicate session/state names rather than accepting an ambiguous cookie.
  map.set(k,map.has(k)?null:v);
 }
 return map;
}
function cookie(name,value,seconds){return `${name}=${value}; Path=/; Max-Age=${Math.floor(seconds)}; HttpOnly; Secure; SameSite=Lax`;}
function baseHeaders(res){
 res.setHeader('Cache-Control','no-store, private, max-age=0');
 res.setHeader('Pragma','no-cache');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Strict-Transport-Security','max-age=31536000');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://accounts.google.com");
}
function respond(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}
function redirect(res,url){res.writeHead(303,{Location:url});res.end();}
const names=['每日行程','交通攻略','机票与住宿','旅行账本','旅行准备'].map((n,i)=>'0'+(i+1)+' '+n);
const headers=['行程','区间','名称/路线','项目','事项'];
function parseBook(data,now){
 const tabs=names.map((n,i)=>{
  const rows=data?.sheets?.find(s=>s.properties?.title===n)?.data?.[0]?.rowData;
  if(!Array.isArray(rows))throw Error('sheet structure');
  const tab=rows.map(r=>(r.values||[]).map((v,j)=>{
   const t=typeof v.formattedValue==='string'?v.formattedValue:'';
   return j>=3&&typeof v.hyperlink==='string'&&v.hyperlink.startsWith('https://')?(['导航','官方链接'].includes(t)?'':t+' ')+v.hyperlink:t;
  })).filter(r=>r.some(Boolean));
  if(tab[0]?.[[2,2,2,0,1][i]]!==headers[i])throw Error('sheet header');
  return tab;
 });
 if(typeof data.properties?.title!=='string'||!data.properties.title)throw Error('sheet title');
 return {title:data.properties.title,tabs,time:now};
}
const files=new Map([
 ['/', ['backend/index.html','text/html; charset=utf-8']], ['/backend-client.js',['backend/client.js','text/javascript; charset=utf-8']],
 ['/style.css',['style.css','text/css; charset=utf-8']], ['/192.png',['192.png','image/png']], ['/512.png',['512.png','image/png']],
]);
export function makeHandler({config:c,store,fetcher=fetch,now=Date.now,root=defaultRoot}){
 const callback=c.origin+'/oauth/callback';
 const upstream=(url,options={})=>fetcher(url,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
 async function tokenRequest(params){
  const r=await upstream('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...params,client_id:c.clientId,client_secret:c.clientSecret})});
  if(!r.ok)return {ok:false,status:r.status};
  return {ok:true,data:await r.json()};
 }
 function access(t){
  const life=Number(t.expires_in)*1000-30000;
  if(typeof t.access_token!=='string'||!t.access_token||!Number.isFinite(life)||life<=0||t.token_type?.toLowerCase()!=='bearer')throw Error('invalid access token');
  return {access:t.access_token,accessUntil:now()+life};
 }
 async function refresh(s){
  const r=await tokenRequest({grant_type:'refresh_token',refresh_token:s.refresh});
  if(!r.ok)return {ok:false,invalid:r.status===400||r.status===401||r.status===403};
  const t=r.data;
  if(t.scope&&!allowedScopes(t.scope))return {ok:false,invalid:true};
  const a=access(t);
  const updated={...s,...a,refresh:typeof t.refresh_token==='string'&&t.refresh_token?t.refresh_token:s.refresh};
  return {ok:true,session:updated};
 }
 async function getSheet(s){
  const params=new URLSearchParams({fields:'properties(title),sheets(properties(title),data(rowData(values(formattedValue,hyperlink))))'});
  names.forEach((n,i)=>params.append('ranges',"'"+n+"'!A1:"+"GIHGD"[i]));
  return upstream('https://sheets.googleapis.com/v4/spreadsheets/'+c.sheet+'?'+params,{headers:{Authorization:'Bearer '+s.access}});
 }
 return async(req,res)=>{
  baseHeaders(res);
  try{
   const u=new URL(req.url,c.origin),method=req.method;
   if(u.origin!==c.origin){respond(res,400,{error:'bad_request'});return}
   if(method==='GET'&&u.pathname==='/healthz'){await store.health();respond(res,200,{ok:true});return}
   if(method==='GET'&&files.has(u.pathname)){
    const [path,type]=files.get(u.pathname);const b=await readFile(resolve(root,path));res.writeHead(200,{'Content-Type':type});res.end(b);return;
   }
   const jar=cookies(req),sid=jar.get(SESSION),sidHash=valid(sid)?hash(sid):null;
   if(method==='POST'&&req.headers.origin!==c.origin){respond(res,403,{error:'origin'});return}
   if(method==='POST'&&u.pathname==='/oauth/start'){
    if(sidHash)await store.deleteSession(sidHash);
    const state=secret(),nonce=secret(),verifier=secret(),stateHash=hash(state);
    await store.putState(stateHash,hash(nonce),seal(c.key,stateHash,{verifier}),now()+STATE_TTL,now());
    res.setHeader('Set-Cookie',[cookie(STATE,nonce,STATE_TTL/1000),cookie(SESSION,'',0)]);
    const p=new URLSearchParams({client_id:c.clientId,redirect_uri:callback,response_type:'code',scope:'openid email '+SHEETS,access_type:'offline',prompt:'consent select_account',include_granted_scopes:'false',state,code_challenge:hash(verifier),code_challenge_method:'S256'});
    redirect(res,'https://accounts.google.com/o/oauth2/v2/auth?'+p);return;
   }
   if(method==='GET'&&u.pathname==='/oauth/callback'){
    res.setHeader('Set-Cookie',cookie(STATE,'',0));
    const state=u.searchParams.get('state'),nonce=jar.get(STATE),code=u.searchParams.get('code');
    if(!valid(state)||!valid(nonce)){redirect(res,'/?auth=failed');return}
    const stateHash=hash(state),rec=await store.takeState(stateHash,hash(nonce),now());
    if(!rec||u.searchParams.has('error')||!code||code.length>4096){redirect(res,'/?auth=failed');return}
    const {verifier}=unseal(c.key,stateHash,rec);
    const r=await tokenRequest({grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:callback});
    if(!r.ok||!allowedScopes(r.data.scope)||typeof r.data.refresh_token!=='string'||!r.data.refresh_token){redirect(res,'/?auth=failed');return}
    const a=access(r.data);
    const identity=await upstream('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+a.access}});
    const user=identity.ok?await identity.json():null;
    if(user?.email_verified!==true||typeof user.sub!=='string'||!safe(String(user.email||'').toLowerCase(),c.owner)){redirect(res,'/?auth=denied');return}
    const id=secret(),idHash=hash(id),refreshLife=Number(r.data.refresh_token_expires_in);
    const until=now()+Math.min(SESSION_TTL,Number.isFinite(refreshLife)&&refreshLife>0?refreshLife*1000:SESSION_TTL);
    const record={...a,refresh:r.data.refresh_token,sub:user.sub,owner:c.owner,until};
    // Check the configured sheet before publishing a session; don't persist its contents.
    const probe=await getSheet(record);
    if(!probe.ok){redirect(res,'/?auth=denied');return}
    parseBook(await probe.json(),now());
    if(sidHash)await store.deleteSession(sidHash);
    await store.putSession(idHash,seal(c.key,idHash,record),until,now());
    res.setHeader('Set-Cookie',[cookie(STATE,'',0),cookie(SESSION,id,(until-now())/1000)]);
    redirect(res,'/');return;
   }
   if(method==='POST'&&u.pathname==='/api/logout'){
    if(sidHash)await store.deleteSession(sidHash);
    res.setHeader('Set-Cookie',cookie(SESSION,'',0));respond(res,200,{ok:true});return;
   }
   if(method==='POST'&&u.pathname==='/api/revoke'){
    let success=false,found=false;
    if(sidHash)await store.withSession(sidHash,now(),async(rec,remove)=>{
      found=true;let s;
      try{s=unseal(c.key,sidHash,rec);const r=await upstream('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:s.refresh})});success=r.ok}catch{}finally{await remove()}
    });
    res.setHeader('Set-Cookie',cookie(SESSION,'',0));respond(res,success?200:409,{ok:success,error:success?undefined:found?'revocation_unconfirmed':'no_session'});return;
   }
   if(method==='POST'&&u.pathname==='/api/book'){
    if(!sidHash){respond(res,401,{error:'sign_in'});return}
    let result={status:401,value:{error:'sign_in'}};
    await store.withSession(sidHash,now(),async(rec,remove,save)=>{
     let s;try{s=unseal(c.key,sidHash,rec)}catch{await remove();return}
     if(s.until<=now()||s.owner!==c.owner){await remove();return}
     let renewed=false;
     const renew=async()=>{
      const r=await refresh(s);
      if(!r.ok){if(r.invalid)await remove();result={status:r.invalid?401:503,value:{error:r.invalid?'sign_in':'temporary'}};return false}
      s=r.session;await save(seal(c.key,sidHash,s));renewed=true;return true;
     };
     if(s.accessUntil<=now()&&!(await renew()))return;
     try{
      let r=await getSheet(s);
      if(r.status===401&&!renewed){if(!(await renew()))return;r=await getSheet(s)}
      if(r.status===401||r.status===403){await remove();result={status:r.status,value:{error:r.status===403?'denied':'sign_in'}};return}
      if(!r.ok){result={status:503,value:{error:'temporary'}};return}
      const book=parseBook(await r.json(),now());
      if(s.until<=now()){await remove();return}
      result={status:200,value:{book,sessionUntil:s.until}};
     }catch{result={status:503,value:{error:'temporary'}}}
    });
    if(result.status===401||result.status===403)res.setHeader('Set-Cookie',cookie(SESSION,'',0));
    respond(res,result.status,result.value);return;
   }
   respond(res,404,{error:'not_found'});
  }catch{
   // Never record request URLs, Google responses, sheet contents or credentials.
   if(!res.headersSent)respond(res,503,{error:'temporary'});else res.end();
  }
 };
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const config=configuration(process.env);
  const {postgresStore}=await import('./store.mjs');
  const store=await postgresStore(process.env.DATABASE_URL);
  createServer(makeHandler({config,store})).listen(Number(process.env.PORT||10000),'0.0.0.0',()=>console.log('Trip server ready'));
 }catch{console.error('Trip startup failed: verify secure environment variables and database');process.exit(1);}
}

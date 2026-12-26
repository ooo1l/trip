import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {makeHandler,SHEETS,configuration} from './server.mjs';
const day=86400000, scope='openid https://www.googleapis.com/auth/userinfo.email '+SHEETS;
const OWNER='owner@example.invalid', ID='SYNTHETIC_SHEET_ID_123456';
const c={origin:'https://trip.example.invalid',key:randomBytes(32),clientId:'test.apps.googleusercontent.com',clientSecret:'SYNTHETIC_CLIENT_SECRET',owner:OWNER,sheet:ID};
const makeStore=()=>{
 const states=new Map(),sessions=new Map();
 return {states,sessions,health:async()=>{},putState:async(id,nonce,payload,expires)=>states.set(id,{nonce,payload,expires}),
 takeState:async(id,nonce,now)=>{const x=states.get(id);if(!x||x.nonce!==nonce||x.expires<=now)return null;states.delete(id);return x.payload},
 putSession:async(id,payload,expires)=>sessions.set(id,{payload,expires}),deleteSession:async id=>sessions.delete(id),
 withSession:async(id,now,fn)=>{const x=sessions.get(id);if(x&&x.expires>now)await fn(x.payload,async()=>sessions.delete(id),async payload=>{x.payload=payload})}};
};
const names=['每日行程','交通攻略','机票与住宿','旅行账本','旅行准备'].map((n,i)=>'0'+(i+1)+' '+n);
const heads=[['日期','时间','行程'],['编号','日期','区间'],['类型','日期','名称/路线'],['项目'],['类别','事项']];
const fixture={properties:{title:'PRIVATE_SYNTHETIC_ITINERARY'},sheets:names.map((n,i)=>({properties:{title:n},data:[{rowData:[{values:heads[i].map(formattedValue=>({formattedValue}))}]}]}))};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
async function setup(t){
 let clock=100000000,refreshes=0,reads=0,revokes=0,exchanges=0,mode='ok',email=OWNER,tokenNum=0;
 let priorRefresh='SYNTHETIC_REFRESH_SECRET',lastAccess='';
 const store=makeStore(), fetcher=async(url,o)=>{
  assert.equal(o.cache,'no-store');assert.equal(o.redirect,'error');
  if(url==='https://oauth2.googleapis.com/token'){
   assert.equal(o.body.get('client_secret'),c.clientSecret);
   if(o.body.get('grant_type')==='authorization_code'){
    exchanges++;assert.equal(o.body.get('redirect_uri'),c.origin+'/oauth/callback');
    assert.match(o.body.get('code_verifier'),/^[A-Za-z0-9_-]{43}$/);
    lastAccess='SYNTHETIC_ACCESS_'+(++tokenNum);
    return json({access_token:lastAccess,refresh_token:priorRefresh,expires_in:3600,token_type:'Bearer',scope:mode==='bad_scope'?scope+' https://www.googleapis.com/auth/drive':scope});
   }
   refreshes++;assert.equal(o.body.get('refresh_token'),priorRefresh);
   if(mode==='invalid_grant')return json({},400);
   if(mode==='refresh_error')return json({},503);
   lastAccess='SYNTHETIC_ACCESS_'+(++tokenNum);
   return json({access_token:lastAccess,expires_in:3600,token_type:'Bearer',scope});
  }
  if(url==='https://openidconnect.googleapis.com/v1/userinfo'){assert.equal(o.headers.Authorization,'Bearer '+lastAccess);return json({email,email_verified:mode!=='unverified',sub:'test-sub'})}
  if(url==='https://oauth2.googleapis.com/revoke'){revokes++;assert.equal(o.body.get('token'),priorRefresh);return json({})}
  assert.ok(url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/'+ID+'?'));
  assert.equal(new URL(url).searchParams.getAll('ranges').length,5);
  assert.equal(o.headers.Authorization,'Bearer '+lastAccess);
  reads++;
  if(mode==='forbidden')return json({},403);
  if(mode==='unauthorized')return json({},401);
  if(mode==='network')throw Error('simulated network');
  if(mode==='bad_sheet')return json({properties:{title:'err'}});
  return json(fixture);
 };
 let server,local;
 const start=async()=>{server=createServer(makeHandler({config:c,store,fetcher,now:()=>clock}));await new Promise(r=>server.listen(0,'127.0.0.1',r));local='http://127.0.0.1:'+server.address().port};
 await start();t.after(()=>new Promise(r=>server.close(r)));
 const req=(path,method='GET',cookie,origin=c.origin)=>fetch(local+path,{method,redirect:'manual',headers:{...(cookie?{cookie}:{}),...(method==='POST'?{origin}:{})}});
 const startLogin=async()=>{const r=await req('/oauth/start','POST');assert.equal(r.status,303);const loc=new URL(r.headers.get('location'));assert.equal(loc.origin,'https://accounts.google.com');assert.equal(loc.searchParams.get('access_type'),'offline');assert.equal(loc.searchParams.get('code_challenge_method'),'S256');assert.equal(loc.searchParams.get('scope'),'openid email '+SHEETS);const ck=r.headers.getSetCookie().find(x=>x.startsWith('__Host-trip_state=')).split(';')[0];return {r,state:loc.searchParams.get('state'),cookie:ck}};
 const finish=async({state,cookie},override)=>req('/oauth/callback?code=FAKE_CODE&state='+state,'GET',override??cookie);
 const login=async()=>{const r=await finish(await startLogin());assert.equal(r.headers.get('location'),'/');const raw=r.headers.getSetCookie().find(x=>x.startsWith('__Host-trip_session='));assert.match(raw,/HttpOnly; Secure; SameSite=Lax/);assert.match(raw,/Max-Age=518400/);return raw.split(';')[0]};
 return {req,startLogin,finish,login,store,setMode:m=>mode=m,setEmail:e=>email=e,advance:ms=>clock+=ms,counts:()=>({refreshes,reads,revokes,exchanges}),restart:async()=>{await new Promise(r=>server.close(r));await start()}};
}
test('configuration fails closed; no client or sheet secrets in source-derived browser shell',()=>{
 assert.throws(()=>configuration({}),/TRIP_ORIGIN/);
 assert.throws(()=>configuration({TRIP_ORIGIN:c.origin,TRIP_ENCRYPTION_KEY:'bad'}),/32 random/);
});
test('owner login, encrypted storage, two-day restart with silent refresh, six-day absolute expiry',async t=>{
 const x=await setup(t), ck=await x.login();
 assert.ok(!ck.includes('SYNTHETIC_'));assert.equal(x.store.sessions.size,1);
 const raw=JSON.stringify([...x.store.sessions]);
 for(const secret of ['SYNTHETIC_REFRESH_SECRET','SYNTHETIC_ACCESS','PRIVATE_SYNTHETIC_ITINERARY',OWNER,ID,ck.split('=')[1]])assert.ok(!raw.includes(secret));
 let r=await x.req('/api/book','POST',ck);assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal((await r.json()).book.title,fixture.properties.title);
 assert.equal(x.counts().refreshes,0);x.advance(2*day);await x.restart();
 r=await x.req('/api/book','POST',ck);assert.equal(r.status,200);assert.equal(x.counts().refreshes,1);
 const body=await r.text();assert.ok(!body.includes('SYNTHETIC_ACCESS')&&!body.includes('SYNTHETIC_REFRESH'));
 x.advance(4*day+1);r=await x.req('/api/book','POST',ck);assert.equal(r.status,401);
});
test('state binds browser, refuses replay and invalid cookie, expiry',async t=>{
 const x=await setup(t), a=await x.startLogin(),b=await x.startLogin();
 let r=await x.finish(a,b.cookie);assert.equal(r.headers.get('location'),'/?auth=failed');assert.equal(x.counts().exchanges,0);
 r=await x.finish(a);assert.equal(r.headers.get('location'),'/');r=await x.finish(a);assert.equal(r.headers.get('location'),'/?auth=failed');
 const z=await x.startLogin();x.advance(11*60000);r=await x.finish(z);assert.equal(r.headers.get('location'),'/?auth=failed');
 r=await x.req('/api/book','POST','__Host-trip_session='+randomBytes(32).toString('base64url'));assert.equal(r.status,401);
});
test('deny wrong Google owner, unverified email and broader scopes',async t=>{
 const x=await setup(t);x.setEmail('other@example.invalid');let r=await x.finish(await x.startLogin());assert.equal(r.headers.get('location'),'/?auth=denied');
 x.setEmail(OWNER);x.setMode('unverified');r=await x.finish(await x.startLogin());assert.equal(r.headers.get('location'),'/?auth=denied');
 x.setMode('bad_scope');r=await x.finish(await x.startLogin());assert.equal(r.headers.get('location'),'/?auth=failed');assert.equal(x.store.sessions.size,0);
});
test('CSRF rejects missing/foreign origin and does not delete sessions',async t=>{
 const x=await setup(t),ck=await x.login();
 for(const p of ['/api/book','/oauth/start','/api/logout','/api/revoke'])assert.equal((await x.req(p,'POST',ck,'https://evil.example.invalid')).status,403);
 assert.equal(x.store.sessions.size,1);assert.equal(x.counts().revokes,0);
});
test('401 refresh once, repeated 401 and 403 invalidate session',async t=>{
 const x=await setup(t);let ck=await x.login();x.setMode('unauthorized');
 assert.equal((await x.req('/api/book','POST',ck)).status,401);assert.equal(x.counts().refreshes,1);assert.equal(x.store.sessions.size,0);
 x.setMode('ok');ck=await x.login();x.setMode('forbidden');assert.equal((await x.req('/api/book','POST',ck)).status,403);assert.equal(x.store.sessions.size,0);
});
test('refresh invalid_grant, transient network failure and bad sheet never return stale data',async t=>{
 const x=await setup(t);let ck=await x.login();x.advance(day);x.setMode('invalid_grant');assert.equal((await x.req('/api/book','POST',ck)).status,401);assert.equal(x.store.sessions.size,0);
 x.setMode('ok');ck=await x.login();x.setMode('network');let r=await x.req('/api/book','POST',ck);assert.equal(r.status,503);assert.ok(!(await r.text()).includes(fixture.properties.title));
 x.setMode('bad_sheet');r=await x.req('/api/book','POST',ck);assert.equal(r.status,503);x.setMode('ok');assert.equal((await x.req('/api/book','POST',ck)).status,200);
});
test('logout deletes session, explicit revoke uses refresh token and deletes session',async t=>{
 const x=await setup(t);let ck=await x.login();let r=await x.req('/api/logout','POST',ck);assert.equal(r.status,200);assert.equal(x.counts().revokes,0);assert.equal(x.store.sessions.size,0);
 ck=await x.login();r=await x.req('/api/revoke','POST',ck);assert.equal(r.status,200);assert.equal(x.counts().revokes,1);assert.equal(x.store.sessions.size,0);
});
test('private server code not served and no public sheet identifier',async t=>{
 const x=await setup(t);
 for(const path of ['/backend/server.mjs','/backend/store.mjs','/backend/package.json','/.env','/api/book'])assert.equal((await x.req(path)).status,404);
 const r=await x.req('/');assert.equal(r.status,200);const body=await r.text();assert.ok(!body.includes(c.sheet)&&!body.includes(c.clientSecret));assert.match(r.headers.get('content-security-policy'),/connect-src 'self'/);
});

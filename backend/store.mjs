// PostgreSQL is the only production persistence layer; no SQLite/free-service filesystem.
export async function postgresStore(url){
 if(!url||!/^postgres(?:ql)?:\/\//.test(url))throw Error('DATABASE_URL required');
 const {Pool}=await import('pg');
 const pool=new Pool({connectionString:url,max:4,connectionTimeoutMillis:5000,idleTimeoutMillis:30000});
 await pool.query(`CREATE TABLE IF NOT EXISTS trip_sessions(id text PRIMARY KEY, payload text NOT NULL, expires bigint NOT NULL);
 CREATE TABLE IF NOT EXISTS trip_states(id text PRIMARY KEY, nonce text NOT NULL, payload text NOT NULL, expires bigint NOT NULL);
 CREATE INDEX IF NOT EXISTS trip_sessions_exp ON trip_sessions(expires);
 CREATE INDEX IF NOT EXISTS trip_states_exp ON trip_states(expires);`);
 const prune=async now=>{await pool.query('DELETE FROM trip_states WHERE expires <= $1',[now]);await pool.query('DELETE FROM trip_sessions WHERE expires <= $1',[now])};
 // Expired ciphertext is also purged while service is awake; startup/request pruning covers restarts.
 await prune(Date.now());
 const timer=setInterval(()=>prune(Date.now()).catch(()=>{}),300000);timer.unref();
 return {
  health:()=>pool.query('SELECT 1'),
  async putState(id,nonce,payload,expires,now){await prune(now);await pool.query('INSERT INTO trip_states VALUES ($1,$2,$3,$4)',[id,nonce,payload,expires])},
  async takeState(id,nonce,now){const x=await pool.query('DELETE FROM trip_states WHERE id=$1 AND nonce=$2 AND expires>$3 RETURNING payload',[id,nonce,now]);return x.rows[0]?.payload??null},
  async putSession(id,payload,expires,now){await prune(now);await pool.query('INSERT INTO trip_sessions VALUES ($1,$2,$3)',[id,payload,expires])},
  async deleteSession(id){await pool.query('DELETE FROM trip_sessions WHERE id=$1',[id])},
  async withSession(id,now,fn){
   const db=await pool.connect();
   try{
    await db.query('BEGIN');await db.query("SET LOCAL lock_timeout = '20s'");await db.query("SET LOCAL idle_in_transaction_session_timeout = '65s'");
    const r=await db.query('SELECT payload FROM trip_sessions WHERE id=$1 AND expires>$2 FOR UPDATE',[id,now]);
    if(r.rows.length)await fn(r.rows[0].payload,()=>db.query('DELETE FROM trip_sessions WHERE id=$1',[id]),payload=>db.query('UPDATE trip_sessions SET payload=$2 WHERE id=$1',[id,payload]));
    await db.query('COMMIT');
   }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}
  }
 };
}

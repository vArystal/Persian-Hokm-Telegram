import pg from 'pg';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const id = `protected-test-${Date.now()}`;
await pool.query("insert into player_profiles (id, display_name, handle, protected) values ($1, $2, $3, true)", [id, id, `@${id}`]);
let deleteBlocked = false;
try { await pool.query("delete from player_profiles where id = $1", [id]); } catch (error) { deleteBlocked = /protected|immutable|cannot delete/i.test(String(error)); }
if (!deleteBlocked) throw new Error('protected DELETE was not blocked');
let unprotectBlocked = false;
try { await pool.query("update player_profiles set protected = false where id = $1", [id]); } catch (error) { unprotectBlocked = /protected|immutable|cannot update/i.test(String(error)); }
if (!unprotectBlocked) throw new Error('protected UPDATE was not blocked');
console.log('protected-profile: PASS');
await pool.end();

// The shop backup's store: the latest copy of each phone's shop, and every change it sent, in Postgres.
import pg from 'pg';

const SCHEMA = [
  `create table if not exists shop_backups (
    phone text primary key, shop text, state jsonb not null, changes_total bigint default 0, updated_at timestamptz default now())`,
  `create table if not exists backup_changes (
    phone text, change_id text, shop text, at timestamptz, text_hi text, text_en text, received_at timestamptz default now(),
    primary key (phone, change_id))`,
  'create index if not exists backup_changes_shop_at on backup_changes (shop, at)',
];

/** `save({ phone, shop, changes, state })`: the copy replaces the phone's last one; a change sent twice is kept once. */
export function createBackupStore(url, log = () => {}) {
  // Railway's private network (*.railway.internal) speaks plain TCP; public database URLs need TLS without a CA check.
  const ssl = /\.railway\.internal(:|\/|$)/.test(url) ? false : { rejectUnauthorized: false };
  const pool = new pg.Pool({ connectionString: url, ssl, max: 3,
    connectionTimeoutMillis: 3000, query_timeout: 10000, statement_timeout: 10000, idleTimeoutMillis: 30_000 });
  // An idle connection dropped by Postgres emits 'error'; with no listener Node would throw it and end the relay.
  pool.on('error', () => log('backups pool error'));
  let ready = null;
  const prepare = () => (ready ||= (async () => { for (const q of SCHEMA) await pool.query(q); })().catch((e) => { ready = null; throw e; }));
  return {
    pool,
    async save({ phone, shop, changes, state }) {
      await prepare();
      const client = await pool.connect();
      try {
        await client.query('begin');
        if (changes.length) {
          const values = [];
          const marks = changes.map((c, i) => {
            values.push(phone, c.id, shop, new Date(c.at), c.textHi, c.textEn);
            const b = i * 6;
            return `(${Array.from({ length: 6 }, (_, k) => `$${b + k + 1}`).join(',')})`;
          });
          await client.query(`insert into backup_changes (phone, change_id, shop, at, text_hi, text_en) values ${marks.join(',')} on conflict do nothing`, values);
        }
        await client.query(
          `insert into shop_backups (phone, shop, state, changes_total, updated_at) values ($1, $2, $3, $4, now())
           on conflict (phone) do update set shop = excluded.shop, state = excluded.state,
             changes_total = shop_backups.changes_total + excluded.changes_total, updated_at = now()`,
          [phone, shop, JSON.stringify(state), changes.length],
        );
        await client.query('commit');
      } catch (e) {
        await client.query('rollback').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

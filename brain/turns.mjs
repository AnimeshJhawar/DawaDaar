// The usage log's store: turns go into one Postgres table, one multi-row insert per batch.
import pg from 'pg';

const SCHEMA = `create table if not exists turns (
  phone text, turn_id text, shop text, version text, at timestamptz, received_at timestamptz default now(),
  lang text, kind text, said text, reply text, via text, intent text, saved boolean, asked boolean,
  primary key (phone, turn_id))`;
const INDEX = 'create index if not exists turns_shop_at on turns (shop, at)';

/** `rows` are TurnRow objects; the same (phone, id) sent twice is stored once. */
export function createTurnStore(url, log = () => {}) {
  // Railway's private network (*.railway.internal) speaks plain TCP; public database URLs need TLS without a CA check.
  const ssl = /\.railway\.internal(:|\/|$)/.test(url) ? false : { rejectUnauthorized: false };
  const pool = new pg.Pool({ connectionString: url, ssl, max: 3,
    connectionTimeoutMillis: 3000, query_timeout: 5000, statement_timeout: 5000, idleTimeoutMillis: 30_000 });
  // An idle connection dropped by Postgres emits 'error'; with no listener Node would throw it and end the whole relay.
  pool.on('error', () => log('turns pool error'));
  let ready = null;
  const prepare = () => (ready ||= (async () => { await pool.query(SCHEMA); await pool.query(INDEX); })().catch((e) => { ready = null; throw e; }));
  return {
    pool,
    async save(rows) {
      if (!rows.length) return;
      await prepare();
      const values = [];
      const marks = rows.map((r, i) => {
        values.push(r.phone, r.id, r.shop, r.version, new Date(r.at), r.lang, r.kind, r.said, r.reply, r.via, r.intent, r.saved, r.asked);
        const b = i * 13;
        return `(${Array.from({ length: 13 }, (_, k) => `$${b + k + 1}`).join(',')})`;
      });
      await pool.query(
        `insert into turns (phone, turn_id, shop, version, at, lang, kind, said, reply, via, intent, saved, asked) values ${marks.join(',')} on conflict do nothing`,
        values,
      );
    },
  };
}

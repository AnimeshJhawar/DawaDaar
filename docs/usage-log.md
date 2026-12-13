# Usage log

After each reply, the app sends one row to the relay: what was said, typed or tapped, and the reply. The relay saves it in the `turns` table of the project's Postgres database. Rows are kept until you delete them.

## What a row holds

| column | meaning |
|---|---|
| `phone` | random id made on the phone the first time it logs; it stays the same for that phone and browser |
| `turn_id` | id of the turn; ids sort by time |
| `shop` | the shop name set in the app |
| `version` | the app build (bundle hash) |
| `at` | when the turn happened, by the phone's clock |
| `received_at` | when the relay saved it |
| `lang` | `hi` or `en`: the language the assistant replied in, which follows the language it was spoken to in (not the screen's language) |
| `kind` | `voice` (spoken), `line` (typed) or `tap` (a button) |
| `said` | the words heard or typed, or `tap: <button>` |
| `reply` | what the app answered |
| `via` | how the line was read: `rules`, `ai`, `reader`, `asked`, `agreed`, `example`, `catalogue`, `notShop`; empty when the line answered a question the app had asked |
| `intent` | what the app took it to mean, such as `bill.add` or `ask.stock`; empty when it understood nothing, and always empty for taps |
| `saved` | true when the turn wrote something to the shop's activity (a bill, stock in, credit) |
| `asked` | true when the reply asked a question back |

Not sent: audio, stock lists, customer lists, phone numbers. Text is cut at 1000 characters.

## Reading it

The database has no public address. Open the Railway project `dawadar`, then the `Postgres` service, then **Data** to browse the table or run the queries below.

Last 50 turns from one phone, newest first:

```sql
select at, kind, said, reply, via, intent, saved, asked
from turns where phone = '<phone>' order by at desc limit 50;
```

Phones of a shop, with their first and last turn:

```sql
select phone, count(*) turns, min(at) first, max(at) last
from turns where shop = '<shop>' group by phone order by last desc;
```

Lines the app did not understand:

```sql
select at, shop, said, reply from turns
where intent is null and kind <> 'tap' order by at desc limit 100;
```

Replies that asked a question back:

```sql
select at, shop, said, reply from turns where asked order by at desc limit 100;
```

Turns per day:

```sql
select date_trunc('day', at) as day, count(*) turns, count(distinct phone) phones
from turns group by 1 order by 1 desc;
```

Delete everything from one phone:

```sql
delete from turns where phone = '<phone>';
```

## Turning it off

- **One phone:** More, then switch off "Keep my conversations on the DawaDaar server". Turns waiting on that phone are cleared too.
- **Everyone:** set `LOG_TURNS=off` on the `brain` service. The relay then answers 503 and saves nothing; phones keep their turns (up to 2000) and send them once it is back on.

## Limits

- Each phone may send 2000 rows a day, and all phones together 50000. Change these with `LOG_ROWS_PER_DAY` and `LOG_ROWS_ALL_PER_DAY` on `brain`. The counts reset when the relay restarts.
- A failed save logs `turns save failed <n> <error code>` in brain's logs, never the text.
- `DATABASE_URL` on `brain` is `${{Postgres.DATABASE_URL}}`, the private address. A URL with `sslmode=require` would make the relay check the certificate, which Railway's private network does not need.

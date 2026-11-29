import { boundedBody, providerConfig } from './providers.mjs';

const table = 'imagine_it_events';
const createTable = `CREATE TABLE IF NOT EXISTS ${table} (
  created_at DateTime DEFAULT now(), session_id String, level LowCardinality(String),
  kind LowCardinality(String), event_id String, object_id String,
  object_name String, source LowCardinality(String), outcome LowCardinality(String)
) ENGINE = MergeTree ORDER BY (level, kind, session_id, event_id)`;
const extendTable = `ALTER TABLE ${table}
  ADD COLUMN IF NOT EXISTS group_id String DEFAULT '',
  ADD COLUMN IF NOT EXISTS player_name String DEFAULT '',
  ADD COLUMN IF NOT EXISTS energy_spent UInt8 DEFAULT 0,
  ADD COLUMN IF NOT EXISTS event_ms UInt64 DEFAULT 0`;

// uniqExact keeps retries idempotent even if an HTTP response is lost after insertion.
const totals = `SELECT uniqExact(tuple(session_id,event_id)) AS attempts,
  uniqExactIf(tuple(session_id,event_id),outcome='won') AS wins,
  uniqExact(lowerUTF8(object_name)) AS objectTypes
  FROM ${table} WHERE kind='attempt' FORMAT JSONEachRow`;

const recentAttempts = `SELECT any(player_name) AS playerName,
  any(object_name) AS objectName, any(energy_spent) AS energySpent, any(outcome) AS result
  FROM ${table} WHERE group_id={groupId:String} AND level={roundLevel:String} AND kind='attempt'
  GROUP BY session_id, event_id ORDER BY max(event_ms) DESC, event_id DESC LIMIT 20 FORMAT JSONEachRow`;

async function query(sql, data = '', params = {}) {
  const url = new URL(process.env.CLICKHOUSE_URL);
  if (
    url.protocol !== 'https:' &&
    !(
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    )
  ) {
    throw new Error('ClickHouse needs HTTPS or a local endpoint.');
  }
  url.searchParams.set(
    'database',
    process.env.CLICKHOUSE_DATABASE || 'default',
  );
  url.searchParams.set('query', sql);
  url.searchParams.set('wait_end_of_query', '1');
  for (const [name, value] of Object.entries(params))
    url.searchParams.set('param_' + name, value);
  const response = await fetch(url, {
    method: 'POST',
    body: data,
    redirect: 'error',
    signal: AbortSignal.timeout(4000),
    headers: {
      'X-ClickHouse-User': process.env.CLICKHOUSE_USER || 'default',
      'X-ClickHouse-Key': process.env.CLICKHOUSE_PASSWORD || '',
    },
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('ClickHouse query failed.');
  }
  return (await boundedBody(response, 64_000)).toString();
}

export function createAnalytics() {
  let attempts = 0,
    wins = 0;
  const objectTypes = new Set();
  const groupAttempts = new Map();
  const pending = [];
  let ready = false,
    flushing = null,
    unavailableUntil = 0;
  function flush() {
    if (flushing) return flushing;
    if (Date.now() < unavailableUntil) return Promise.resolve(false);
    flushing = (async () => {
      try {
        if (!ready) {
          await query(createTable);
          await query(extendTable);
          ready = true;
        }
        while (pending.length) {
          const batch = pending.slice(0, 100);
          await query(
            `INSERT INTO ${table} (session_id, level, kind, event_id, object_id, object_name, source, outcome, group_id, player_name, energy_spent, event_ms) FORMAT JSONEachRow`,
            batch.map((row) => JSON.stringify(row)).join('\n'),
          );
          pending.splice(0, batch.length);
        }
        return true;
      } catch {
        unavailableUntil = Date.now() + 5000;
        return false;
      }
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  }
  return {
    record(row) {
      if (row.kind === 'attempt') {
        attempts++;
        if (row.outcome === 'won') wins++;
        objectTypes.add(row.object_name.toLowerCase());
        const key = row.group_id + '/' + row.level;
        const recent = groupAttempts.get(key) ?? [];
        recent.unshift({
          playerName: row.player_name,
          objectName: row.object_name,
          energySpent: row.energy_spent,
          outcome: row.outcome,
        });
        if (recent.length > 20) recent.pop();
        groupAttempts.delete(key);
        groupAttempts.set(key, recent);
        if (groupAttempts.size > 1024)
          groupAttempts.delete(groupAttempts.keys().next().value);
      }
      if (providerConfig().clickhouse && pending.length < 2000) {
        pending.push({ ...row, event_ms: Date.now() });
        void flush();
      }
    },
    async comparison(groupId, level) {
      if (providerConfig().clickhouse && (await flush())) {
        try {
          const data = (
            await query(recentAttempts, '', { groupId, roundLevel: level })
          ).trim();
          const attempts = data
            ? data.split('\n').map((line) => {
                const { playerName, objectName, energySpent, result } =
                  JSON.parse(line);
                return {
                  playerName,
                  objectName,
                  energySpent: Number(energySpent),
                  outcome: result,
                };
              })
            : [];
          return { source: 'clickhouse', attempts };
        } catch {
          unavailableUntil = Date.now() + 5000;
        }
      }
      return {
        source: 'local',
        attempts: groupAttempts.get(groupId + '/' + level) ?? [],
      };
    },
    async stats() {
      if (providerConfig().clickhouse && (await flush())) {
        try {
          const row = JSON.parse(await query(totals));
          return {
            attempts: Number(row.attempts),
            wins: Number(row.wins),
            objectTypes: Number(row.objectTypes),
            source: 'clickhouse',
          };
        } catch {
          unavailableUntil = Date.now() + 5000;
        }
      }
      return { attempts, wins, objectTypes: objectTypes.size, source: 'local' };
    },
  };
}

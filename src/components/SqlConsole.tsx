import { useEffect, useMemo, useRef, useState } from 'react';
import { rows as runRows, type Db } from '../lib/db';

const EXAMPLES: { label: string; sql: string }[] = [
  {
    label: 'Schedule and cost by trade',
    sql: `SELECT phase,
       ROUND(SUM(ev) / SUM(pv), 2)  AS schedule_index,
       ROUND(SUM(ev) / SUM(ac), 2)  AS cost_index,
       ROUND((SUM(ev) - SUM(pv)) / 1e6, 2) AS behind_musd
FROM v_earned_value
WHERE week = 28 AND pv > 0
GROUP BY phase
ORDER BY schedule_index;`,
  },
  {
    label: 'Piling: limestone blocks against the rest',
    sql: `SELECT CASE b.shallow_rock WHEN 1 THEN 'shallow limestone' ELSE 'normal ground' END AS ground,
       COUNT(*) AS blocks,
       ROUND(SUM(e.ev) / SUM(e.pv), 2) AS schedule_index,
       ROUND(SUM(e.ev) / SUM(e.ac), 2) AS cost_index
FROM v_earned_value e
JOIN blocks b ON b.id = e.block_id
WHERE e.week = 28 AND e.phase = 'Piling' AND e.pv > 0
GROUP BY b.shallow_rock;`,
  },
  {
    label: 'Eight blocks furthest behind',
    sql: `SELECT b.name AS block,
       ROUND(SUM(e.ev) / SUM(e.pv), 2) AS schedule_index,
       ROUND((SUM(e.ev) - SUM(e.pv)) / 1e3) AS behind_kusd
FROM v_earned_value e
JOIN blocks b ON b.id = e.block_id
WHERE e.week = 28 AND e.pv > 0
GROUP BY b.name
ORDER BY SUM(e.ev) - SUM(e.pv)
LIMIT 8;`,
  },
  {
    label: 'Contractor scorecard',
    sql: `SELECT contractor,
       ROUND(spi, 2) AS schedule_index,
       ROUND(cpi, 2) AS cost_index,
       ROUND(ac / 1e6, 1) AS spent_musd
FROM v_contractor_week
WHERE week = 28
ORDER BY schedule_index;`,
  },
  {
    label: 'RFIs open longer than four weeks',
    sql: `SELECT id, title, priority,
       28 - opened_week AS weeks_open,
       ball_in_court
FROM rfis
WHERE closed_week IS NULL AND 28 - opened_week > 4
ORDER BY weeks_open DESC;`,
  },
  {
    label: 'Risk exposure by category',
    sql: `SELECT category,
       COUNT(*) AS risks,
       MAX(probability * impact) AS worst_score,
       ROUND(SUM(cost_exposure) / 1e6, 2) AS exposure_musd
FROM risks
WHERE closed_week IS NULL
GROUP BY category
ORDER BY exposure_musd DESC;`,
  },
  {
    label: 'Weather losses by week',
    sql: `SELECT week, headcount, man_hours, weather_hours_lost, near_misses
FROM weekly_site
WHERE weather_hours_lost > 0
ORDER BY weather_hours_lost DESC;`,
  },
];

interface Result {
  columns: string[];
  data: unknown[][];
  ms: number;
  shown: number;
  total: number;
}

const MAX_ROWS = 200;

export default function SqlConsole({ db }: { db: Db }) {
  const [sql, setSql] = useState(EXAMPLES[0].sql);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);

  const schema = useMemo(() => {
    const objs = runRows<{ name: string; type: string }>(
      db,
      `SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') ORDER BY type DESC, name`,
    );
    return objs.map((o) => ({
      ...o,
      columns: runRows<{ name: string }>(db, `PRAGMA table_info(${o.name})`).map((c) => c.name),
    }));
  }, [db]);

  function run(text = sql) {
    setError(null);
    if (!/^\s*(select|with)\b/i.test(text)) {
      setError('This console is read-only. Start the query with SELECT or WITH.');
      return;
    }
    try {
      const t0 = performance.now();
      const res = db.exec(text);
      const ms = performance.now() - t0;
      if (!res.length) {
        setResult({ columns: [], data: [], ms, shown: 0, total: 0 });
        return;
      }
      const { columns, values } = res[res.length - 1];
      setResult({
        columns,
        data: values.slice(0, MAX_ROWS),
        ms,
        shown: Math.min(values.length, MAX_ROWS),
        total: values.length,
      });
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  useEffect(() => {
    if (!ran.current) {
      ran.current = true;
      run(EXAMPLES[0].sql);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cell = (v: unknown) => {
    if (v == null) return <span className="faint">null</span>;
    if (typeof v === 'number')
      return Number.isInteger(v)
        ? v.toLocaleString('en-US')
        : v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
    return String(v);
  };

  return (
    <div className="sql">
      <div className="sql-side">
        <h3>Try a query</h3>
        <ul className="examples">
          {EXAMPLES.map((ex) => (
            <li key={ex.label}>
              <button
                type="button"
                onClick={() => {
                  setSql(ex.sql);
                  run(ex.sql);
                }}
              >
                {ex.label}
              </button>
            </li>
          ))}
        </ul>
        <h3>Tables and views</h3>
        <div className="schema">
          {schema.map((o) => (
            <details key={o.name}>
              <summary>
                {o.name} <small>{o.type}</small>
              </summary>
              <p>{o.columns.join(', ')}</p>
            </details>
          ))}
        </div>
      </div>

      <div className="sql-main">
        <label className="visually-hidden" htmlFor="sql-input">
          SQL query
        </label>
        <textarea
          id="sql-input"
          value={sql}
          spellCheck={false}
          onChange={(e) => setSql(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              run();
            }
          }}
          rows={9}
        />
        <div className="sql-bar">
          <button type="button" className="btn btn-solid" onClick={() => run()}>
            Run query
          </button>
          <span className="faint">
            Ctrl or Cmd plus Enter also runs it. Weeks in the examples are the latest update, 28.
          </span>
        </div>

        {error && (
          <p className="sql-error" role="alert">
            {error}
          </p>
        )}
        {result && (
          <>
            <p className="faint" aria-live="polite">
              {result.total} {result.total === 1 ? 'row' : 'rows'} in {result.ms.toFixed(1)} ms
              {result.total > result.shown ? `, showing the first ${result.shown}` : ''}
            </p>
            <div className="table-wrap sql-result">
              <table className="tbl tbl-sql">
                <thead>
                  <tr>
                    {result.columns.map((c) => (
                      <th key={c} scope="col">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((r, i) => (
                    <tr key={i}>
                      {r.map((v, j) => (
                        <td key={j} className={typeof v === 'number' ? undefined : 'left'}>
                          {cell(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

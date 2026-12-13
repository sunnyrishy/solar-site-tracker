import { useMemo, useState } from 'react';
import { money, signedMoney } from '../lib/format';
import type { GroupRow } from '../lib/queries';
import { Chip } from './ui';

interface Props {
  phases: GroupRow[];
  contractors: GroupRow[];
  phaseContractor: Map<string, string>;
}

type Key = 'name' | 'bac' | 'pv' | 'ev' | 'ac' | 'sv' | 'cv' | 'spi' | 'cpi' | 'eac';

interface Row extends GroupRow {
  sv: number;
  cv: number;
  eac: number;
  who?: string;
}

const COLS: { key: Key; label: string; title?: string }[] = [
  { key: 'bac', label: 'Budget' },
  { key: 'pv', label: 'Planned', title: 'Planned value: what the plan says should be done by now' },
  { key: 'ev', label: 'Earned', title: 'Earned value: budget for the work actually finished' },
  { key: 'ac', label: 'Spent', title: 'Actual cost to date' },
  { key: 'sv', label: 'Schedule gap', title: 'Earned minus planned. Negative means behind.' },
  { key: 'cv', label: 'Cost gap', title: 'Earned minus spent. Negative means over budget.' },
  { key: 'spi', label: 'Schedule index' },
  { key: 'cpi', label: 'Cost index' },
  { key: 'eac', label: 'Forecast cost', title: 'Budget divided by the cost index' },
];

export default function PackageTable({ phases, contractors, phaseContractor }: Props) {
  const [view, setView] = useState<'phase' | 'contractor'>('phase');
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: 'sv', dir: 1 });

  const rows = useMemo<Row[]>(() => {
    const src = view === 'phase' ? phases : contractors;
    return src.map((g) => ({
      ...g,
      sv: g.ev - g.pv,
      cv: g.ev - g.ac,
      eac: g.cpi ? g.bac / g.cpi : g.bac,
      who: view === 'phase' ? phaseContractor.get(g.name) : undefined,
    }));
  }, [view, phases, contractors, phaseContractor]);

  const sorted = useMemo(() => {
    const k = sort.key;
    return [...rows].sort((a, b) => {
      if (k === 'name') return a.name.localeCompare(b.name) * sort.dir;
      const av = (a[k] ?? 99) as number;
      const bv = (b[k] ?? 99) as number;
      return (av - bv) * sort.dir;
    });
  }, [rows, sort]);

  const total = useMemo(() => {
    const t = rows.reduce(
      (a, r) => ({ bac: a.bac + r.bac, pv: a.pv + r.pv, ev: a.ev + r.ev, ac: a.ac + r.ac }),
      { bac: 0, pv: 0, ev: 0, ac: 0 },
    );
    return { ...t, spi: t.pv ? t.ev / t.pv : null, cpi: t.ac ? t.ev / t.ac : null };
  }, [rows]);

  const head = (key: Key, label: string, title?: string) => (
    <th
      key={key}
      scope="col"
      aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
      title={title}
    >
      <button
        type="button"
        onClick={() =>
          setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: 1 }))
        }
      >
        {label}
        <span aria-hidden="true">{sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</span>
      </button>
    </th>
  );

  const gap = (n: number) => <span className={n < -1000 ? 'neg' : undefined}>{signedMoney(n)}</span>;

  return (
    <div>
      <div className="seg seg-small" role="group" aria-label="Group by">
        <button type="button" aria-pressed={view === 'phase'} onClick={() => setView('phase')}>
          By trade
        </button>
        <button type="button" aria-pressed={view === 'contractor'} onClick={() => setView('contractor')}>
          By contractor
        </button>
      </div>
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              {head('name', view === 'phase' ? 'Trade' : 'Contractor')}
              {COLS.map((c) => head(c.key, c.label, c.title))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.name}>
                <th scope="row">
                  {r.name}
                  {r.who && <small>{r.who}</small>}
                </th>
                <td>{money(r.bac)}</td>
                <td>{money(r.pv)}</td>
                <td>{money(r.ev)}</td>
                <td>{money(r.ac)}</td>
                <td>{gap(r.sv)}</td>
                <td>{gap(r.cv)}</td>
                <td>
                  <Chip value={r.spi} />
                </td>
                <td>
                  <Chip value={r.cpi} />
                </td>
                <td>{money(r.eac)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Whole site</th>
              <td>{money(total.bac)}</td>
              <td>{money(total.pv)}</td>
              <td>{money(total.ev)}</td>
              <td>{money(total.ac)}</td>
              <td>{gap(total.ev - total.pv)}</td>
              <td>{gap(total.ev - total.ac)}</td>
              <td>
                <Chip value={total.spi} />
              </td>
              <td>
                <Chip value={total.cpi} />
              </td>
              <td>{money(total.cpi ? total.bac / total.cpi : total.bac)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

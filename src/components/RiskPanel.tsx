import { Fragment, useMemo, useState } from 'react';
import { money } from '../lib/format';
import { riskScore, riskStatusAt } from '../lib/metrics';
import type { RiskRow } from '../lib/queries';

interface Props {
  risks: RiskRow[];
  week: number;
}

const band = (score: number) => (score >= 15 ? 'high' : score >= 8 ? 'mid' : 'low');

export default function RiskPanel({ risks, week }: Props) {
  const [open, setOpen] = useState<string | null>(null);

  const rows = useMemo(
    () => risks.map((r) => ({ ...r, now: riskStatusAt(r, week), score: riskScore(r) })),
    [risks, week],
  );
  const live = rows.filter((r) => r.now !== 'Closed');
  const exposure = live.reduce((a, r) => a + r.cost_exposure, 0);
  const longest = live.reduce(
    (a, r) => (r.schedule_exposure_days > a.schedule_exposure_days ? r : a),
    live[0],
  );

  const cells: React.ReactElement[] = [];
  for (let p = 5; p >= 1; p--) {
    for (let i = 1; i <= 5; i++) {
      const here = live.filter((r) => r.probability === p && r.impact === i);
      cells.push(
        <div key={`${p}-${i}`} className={`cell cell-${band(p * i)}`} role="gridcell">
          {here.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`rid${open === r.id ? ' rid-on' : ''}`}
              onClick={() => setOpen(open === r.id ? null : r.id)}
              aria-label={`${r.id}, ${r.title}`}
            >
              {r.id}
            </button>
          ))}
        </div>,
      );
    }
  }

  return (
    <div className="risk-layout">
      <div className="matrix-wrap">
        <div className="matrix-axis-y" aria-hidden="true">
          Probability
        </div>
        <div className="matrix" role="grid" aria-label="Risk matrix, probability against impact">
          {cells}
        </div>
        <div className="matrix-axis-x" aria-hidden="true">
          Impact
        </div>
        <p className="matrix-note">
          {live.length} live risks carry {money(exposure)} of cost exposure.
          {longest
            ? ` The longest schedule exposure is ${longest.schedule_exposure_days} days, ${longest.id}.`
            : ''}{' '}
          Exposures overlap, so they do not add up.
        </p>
      </div>

      <div className="table-wrap">
        <table className="tbl tbl-risk">
          <thead>
            <tr>
              <th scope="col">Risk</th>
              <th scope="col">Score</th>
              <th scope="col">Status</th>
              <th scope="col">Owner</th>
              <th scope="col">Cost</th>
              <th scope="col">Days</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Fragment key={r.id}>
                <tr className={r.now === 'Closed' ? 'is-closed' : undefined}>
                  <th scope="row">
                    <button
                      type="button"
                      className="row-toggle"
                      aria-expanded={open === r.id}
                      onClick={() => setOpen(open === r.id ? null : r.id)}
                    >
                      <span className="rid-inline">{r.id}</span> {r.title}
                    </button>
                    <small>{r.category}</small>
                  </th>
                  <td>
                    <span className={`score score-${band(r.score)}`}>{r.score}</span>
                  </td>
                  <td>
                    <span className={`status status-${r.now.toLowerCase()}`}>{r.now}</span>
                  </td>
                  <td className="left">{r.owner}</td>
                  <td>{r.cost_exposure ? money(r.cost_exposure) : 'n/a'}</td>
                  <td>{r.schedule_exposure_days || 'n/a'}</td>
                </tr>
                {open === r.id && (
                  <tr className="detail">
                    <td colSpan={6}>
                      <p>
                        <strong>What we are doing:</strong> {r.mitigation}
                      </p>
                      <p className="faint">
                        Opened in week {r.opened_week}. Probability {r.probability} of 5, impact {r.impact} of
                        5.
                        {r.phase ? ` Affects ${r.phase.toLowerCase()}.` : ''}
                      </p>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

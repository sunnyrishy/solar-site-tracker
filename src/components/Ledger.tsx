import type { BlockState } from '../lib/blocks';
import { idx, money, pct, shortDate, weekDate } from '../lib/format';
import { STATUS_LABEL, statusOf, type Summary } from '../lib/metrics';
import type { RfiRow, SiteInfo } from '../lib/queries';
import { Chip } from './ui';

interface LedgerProps {
  site: SiteInfo;
  week: number;
  dateRange: string;
  summary: Summary;
  rfis: RfiRow[];
  highRisks: number;
  recordables: number;
  trir: number;
  selected: BlockState | null;
  onClear: () => void;
}

export default function Ledger({
  site,
  week,
  dateRange,
  summary: s,
  rfis,
  highRisks,
  recordables,
  trir,
  selected,
  onClear,
}: LedgerProps) {
  const complete = s.bac ? s.ev / s.bac : 0;
  const planned = s.bac ? s.pv / s.bac : 0;
  const overdue = rfis.filter((r) => r.due_week < week).length;
  const spiStatus = statusOf(s.spi);
  const cpiStatus = statusOf(s.cpi);
  const finishWeek = Math.ceil(s.finishWeek);
  const finishDate = shortDate(weekDate(site.week1_date, finishWeek));
  const over = s.eac - s.bac;

  return (
    <aside className="ledger" aria-label="Site readings">
      {selected && (
        <div className="block-panel block-top" aria-live="polite">
          <div className="block-head">
            <h3>Block {selected.info.name}</h3>
            <button type="button" className="link-btn" onClick={onClear}>
              Clear
            </button>
          </div>
          <p className="sub">
            5 MWac, {selected.info.acres} acres{selected.info.shallow_rock ? ', shallow limestone' : ''}
          </p>
          <table className="tbl tbl-mini">
            <thead>
              <tr>
                <th scope="col">Trade</th>
                <th scope="col">Done</th>
                <th scope="col">Plan</th>
                <th scope="col">Index</th>
              </tr>
            </thead>
            <tbody>
              {selected.phases.map((p) => (
                <tr key={p.phase}>
                  <th scope="row">{p.phase}</th>
                  <td>{pct(p.actual, 0)}</td>
                  <td>{pct(p.planned, 0)}</td>
                  <td>{p.planned > 0.005 ? <Chip value={p.spi} /> : <span className="faint">n/a</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>Readings, week {week}</h2>
      <p className="sub">{dateRange}</p>

      <dl className="readings">
        <div className="reading">
          <dt>Complete</dt>
          <dd>{pct(complete)}</dd>
          <div className="meter" role="img" aria-label={`${pct(complete)} earned, ${pct(planned)} planned`}>
            <span className="meter-fill" style={{ width: `${complete * 100}%` }} />
            <span className="meter-plan" style={{ left: `${planned * 100}%` }} />
          </div>
          <div className="note">Plan says {pct(planned)} by now</div>
        </div>

        <div className="reading">
          <dt>Schedule index</dt>
          <dd>{idx(s.spi)}</dd>
          <div className="note">
            <Chip value={s.spi} status={spiStatus} /> {STATUS_LABEL[spiStatus]}.
            {s.spi != null ? ` Earned schedule says week ${s.es.toFixed(1)} of the plan.` : ''}
          </div>
        </div>

        <div className="reading">
          <dt>Cost index</dt>
          <dd>{idx(s.cpi)}</dd>
          <div className="note">
            <Chip value={s.cpi} status={cpiStatus} /> {STATUS_LABEL[cpiStatus]}. Spent {money(s.ac)} for{' '}
            {money(s.ev)} of work.
          </div>
        </div>

        <div className="reading">
          <dt>Forecast cost</dt>
          <dd>{money(s.eac)}</dd>
          <div className="note">
            Budget {money(s.bac)},{' '}
            {Math.abs(over) < 1000 ? 'on budget' : over > 0 ? `${money(over)} over` : `${money(-over)} under`}{' '}
            at this cost index
          </div>
        </div>

        <div className="reading">
          <dt>Forecast finish</dt>
          <dd>Week {finishWeek}</dd>
          <div className="note">
            {finishDate}. Plan is week {site.planned_finish_week}
            {s.slipWeeks >= 0.5 ? `, so ${s.slipWeeks.toFixed(1)} weeks late` : ''}
          </div>
        </div>

        <div className="reading">
          <dt>Open RFIs</dt>
          <dd>{rfis.length}</dd>
          <div className="note">{overdue} past due</div>
        </div>

        <div className="reading">
          <dt>Risks scoring 15 or more</dt>
          <dd>{highRisks}</dd>
        </div>

        <div className="reading">
          <dt>Recordables to date</dt>
          <dd>{recordables}</dd>
          <div className="note">Recordable rate {trir.toFixed(2)}</div>
        </div>
      </dl>

      {!selected && (
        <p className="faint hint">Pick a block on the model to see how each trade is doing there.</p>
      )}
    </aside>
  );
}

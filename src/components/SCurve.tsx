import { useMemo, useState } from 'react';
import { money } from '../lib/format';
import type { Summary } from '../lib/metrics';
import type { SeriesPoint } from '../lib/queries';

interface Props {
  series: SeriesPoint[];
  week: number;
  maxWeek: number;
  plannedFinish: number;
  summary: Summary;
  onWeek: (w: number) => void;
}

const W = 940;
const H = 440;
const M = { l: 62, r: 138, t: 30, b: 42 };

export default function SCurve({ series, week, maxWeek, plannedFinish, summary: s, onWeek }: Props) {
  const [hover, setHover] = useState<number | null>(null);

  const geo = useMemo(() => {
    const finish = Math.ceil(s.finishWeek);
    const xMax = Math.max(60, finish + 3);
    const yTop = Math.ceil((Math.max(s.bac, s.eac) * 1.06) / 5e7) * 5e7;
    const x = (w: number) => M.l + (w / xMax) * (W - M.l - M.r);
    const y = (v: number) => H - M.b - (v / yTop) * (H - M.t - M.b);
    const pvAt = (t: number) => {
      if (t <= 0) return 0;
      if (t >= series.length) return series[series.length - 1].pv;
      const i = Math.floor(t);
      const a = i === 0 ? 0 : series[i - 1].pv;
      const b = series[i].pv;
      return a + (b - a) * (t - i);
    };
    const line = (pts: [number, number][]) =>
      pts.map(([a, b], i) => `${i ? 'L' : 'M'}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join(' ');

    const planned = line([[0, 0], ...series.map((p) => [p.week, p.pv] as [number, number])]);
    const upTo = series.filter((p) => p.week <= week && p.ev != null && p.ac != null);
    const earned = line([[0, 0], ...upTo.map((p) => [p.week, p.ev as number] as [number, number])]);
    const spent = line([[0, 0], ...upTo.map((p) => [p.week, p.ac as number] as [number, number])]);

    // The forecast is the plan stretched in time by the earned-schedule index.
    const fc: [number, number][] = [[week, s.ev]];
    const spit = s.spit && s.spit > 0 ? s.spit : 1;
    for (let t = week + 1; t < s.finishWeek; t += 1) fc.push([t, pvAt(t * spit)]);
    fc.push([s.finishWeek, s.bac]);
    const forecast = line(fc);

    const xTicks: number[] = [];
    for (let t = 0; t <= xMax; t += 4) xTicks.push(t);
    const yTicks: number[] = [];
    for (let v = 0; v <= yTop; v += 5e7) yTicks.push(v);
    return { xMax, yTop, x, y, planned, earned, spent, forecast, xTicks, yTicks, finish };
  }, [series, week, s]);

  const at = hover ?? week;
  const row = series[Math.min(Math.max(at, 1), series.length) - 1];
  const known = row.ev != null;

  function weekFromEvent(e: React.MouseEvent<SVGSVGElement>): number {
    const r = e.currentTarget.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    const w = Math.round(((vx - M.l) / (W - M.l - M.r)) * geo.xMax);
    return Math.min(Math.max(w, 1), maxWeek);
  }

  const evAbove = s.ev >= s.ac;
  const aria = `S-curve. At week ${week} planned value is ${money(s.pv)}, earned value ${money(s.ev)} and actual cost ${money(s.ac)}.`;

  return (
    <figure className="scurve">
      <div className="scurve-read" aria-live="off">
        <strong>Week {at}</strong>
        <span>Planned {money(row.pv)}</span>
        {known ? (
          <>
            <span>Earned {money(row.ev as number)}</span>
            <span>Spent {money(row.ac as number)}</span>
          </>
        ) : (
          <span className="faint">No actuals beyond week {maxWeek}</span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={aria}
        onMouseMove={(e) => setHover(weekFromEvent(e))}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => onWeek(weekFromEvent(e))}
      >
        {geo.yTicks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={W - M.r} y1={geo.y(v)} y2={geo.y(v)} className="grid" />
            <text x={M.l - 10} y={geo.y(v) + 4} textAnchor="end" className="tick">
              {v === 0 ? '$0' : `$${v / 1e6}M`}
            </text>
          </g>
        ))}
        {geo.xTicks.map((t) => (
          <text key={t} x={geo.x(t)} y={H - M.b + 20} textAnchor="middle" className="tick">
            {t}
          </text>
        ))}
        <text x={(M.l + W - M.r) / 2} y={H - 4} textAnchor="middle" className="axis-title">
          Project week
        </text>

        {/* budget and forecast cost */}
        <line x1={M.l} x2={W - M.r} y1={geo.y(s.bac)} y2={geo.y(s.bac)} className="budget" />
        <text x={M.l + 6} y={geo.y(s.bac) - 7} className="lbl">
          Budget {money(s.bac)}
        </text>
        {s.eac > s.bac * 1.005 && (
          <>
            <line x1={geo.x(week)} x2={geo.x(geo.xMax)} y1={geo.y(s.eac)} y2={geo.y(s.eac)} className="eac" />
            <text x={geo.x(geo.xMax) + 6} y={geo.y(s.eac) + 4} className="lbl lbl-pink">
              Forecast cost {money(s.eac)}
            </text>
          </>
        )}

        {/* the plan, then what happened */}
        <path d={geo.planned} className="line line-plan" />
        <path d={geo.forecast} className="line line-fc" />
        <path d={geo.spent} className="line line-ac" />
        <path d={geo.earned} className="line line-ev" />

        <text x={geo.x(plannedFinish) + 8} y={geo.y(s.bac) + 16} className="lbl lbl-muted">
          Planned
        </text>
        <text x={geo.x(geo.finish) + 8} y={geo.y(s.bac) - 7} className="lbl lbl-blue">
          Forecast
        </text>
        <text x={geo.x(week) - 8} y={geo.y(s.ac) + (evAbove ? 18 : -9)} textAnchor="end" className="lbl">
          Spent
        </text>
        <text x={geo.x(week) + 12} y={geo.y(s.ev) + (evAbove ? -12 : 24)} className="lbl lbl-blue">
          Earned
        </text>

        {/* selected week */}
        <line x1={geo.x(week)} x2={geo.x(week)} y1={M.t - 6} y2={H - M.b} className="week-rule" />
        <circle cx={geo.x(week)} cy={geo.y(s.pv)} r="4" className="dot dot-plan" />
        <circle cx={geo.x(week)} cy={geo.y(s.ac)} r="4" className="dot dot-ac" />
        <circle cx={geo.x(week)} cy={geo.y(s.ev)} r="5" className="dot dot-ev" />
        {hover != null && hover !== week && (
          <line x1={geo.x(hover)} x2={geo.x(hover)} y1={M.t - 6} y2={H - M.b} className="hover-rule" />
        )}
        <rect x={M.l} y={M.t - 6} width={W - M.l - M.r} height={H - M.t - M.b + 6} fill="transparent" />
      </svg>
      <figcaption>
        Click the chart to jump to a week. The dashed blue line is the plan stretched by the current schedule
        index, which is how the forecast finish is worked out.
      </figcaption>
    </figure>
  );
}

import { useMemo } from 'react';
import { money } from '../lib/format';
import type { SeriesPoint } from '../lib/queries';

interface Props {
  series: SeriesPoint[];
  week: number;
  maxWeek: number;
}

const W = 940;
const H = 252;
const M = { l: 62, r: 138, t: 18, b: 46 };

/**
 * The S-curve hides the story because the budget dwarfs the gaps. This chart pulls the
 * two gaps out on their own: earned minus planned, and earned minus spent.
 */
export default function GapChart({ series, week, maxWeek }: Props) {
  const geo = useMemo(() => {
    const pts = series
      .filter((p) => p.ev != null && p.ac != null)
      .map((p) => ({ week: p.week, sv: (p.ev as number) - p.pv, cv: (p.ev as number) - (p.ac as number) }));
    const low = Math.min(...pts.map((p) => Math.min(p.sv, p.cv)));
    const yMin = Math.floor(low / 5e6) * 5e6;
    const yMax = 2e6;
    const x = (w: number) => M.l + (w / 60) * (W - M.l - M.r);
    const y = (v: number) => M.t + ((yMax - v) / (yMax - yMin)) * (H - M.t - M.b);
    const upTo = pts.filter((p) => p.week <= week);
    const path = (k: 'sv' | 'cv') =>
      [{ week: 0, sv: 0, cv: 0 }, ...upTo]
        .map((p, i) => `${i ? 'L' : 'M'}${x(p.week).toFixed(1)},${y(p[k]).toFixed(1)}`)
        .join(' ');
    const ticks: number[] = [];
    for (let v = 0; v >= yMin; v -= 5e6) ticks.push(v);
    const now = upTo[upTo.length - 1] ?? { week: 0, sv: 0, cv: 0 };
    return { x, y, sv: path('sv'), cv: path('cv'), ticks, now, yMin };
  }, [series, week]);

  const labelGap = Math.abs(geo.y(geo.now.sv) - geo.y(geo.now.cv));
  const svAbove = geo.now.sv >= geo.now.cv;

  return (
    <figure className="scurve gap">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Gaps to plan at week ${week}: schedule ${money(geo.now.sv)}, cost ${money(geo.now.cv)}.`}
      >
        {geo.ticks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={W - M.r} y1={geo.y(v)} y2={geo.y(v)} className={v === 0 ? 'zero' : 'grid'} />
            <text x={M.l - 10} y={geo.y(v) + 4} textAnchor="end" className="tick">
              {v === 0 ? '$0' : `-$${Math.abs(v) / 1e6}M`}
            </text>
          </g>
        ))}
        {Array.from({ length: 16 }, (_, i) => i * 4).map((t) => (
          <text key={t} x={geo.x(t)} y={H - M.b + 18} textAnchor="middle" className="tick">
            {t}
          </text>
        ))}
        <path d={geo.sv} className="line line-ev" />
        <path d={geo.cv} className="line line-ac" />
        <line x1={geo.x(week)} x2={geo.x(week)} y1={M.t} y2={H - M.b} className="week-rule" />
        <circle cx={geo.x(week)} cy={geo.y(geo.now.sv)} r="4.5" className="dot dot-ev" />
        <circle cx={geo.x(week)} cy={geo.y(geo.now.cv)} r="4.5" className="dot dot-ac" />
        <text
          x={geo.x(week) + 12}
          y={geo.y(geo.now.sv) + (svAbove ? (labelGap < 22 ? -8 : 4) : labelGap < 22 ? 16 : 4)}
          className="lbl lbl-blue"
        >
          Schedule gap {money(geo.now.sv)}
        </text>
        <text
          x={geo.x(week) + 12}
          y={geo.y(geo.now.cv) + (svAbove ? (labelGap < 22 ? 16 : 4) : labelGap < 22 ? -8 : 4)}
          className="lbl"
        >
          Cost gap {money(geo.now.cv)}
        </text>
        <text x={(M.l + W - M.r) / 2} y={H - 6} textAnchor="middle" className="axis-title">
          Project week, latest update is week {maxWeek}
        </text>
      </svg>
      <figcaption>
        Earned minus planned (schedule gap) and earned minus spent (cost gap). Below zero is behind or over.
      </figcaption>
    </figure>
  );
}

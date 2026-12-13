import { pct } from '../lib/format';
import { ALL_PHASES, BLOCK_PHASES, type GroupRow } from '../lib/queries';
import { Chip } from './ui';

interface Props {
  groups: GroupRow[];
  contractors: Map<string, string>;
  focus: string | null;
  onFocus: (p: string | null) => void;
}

const isBlockPhase = (p: string) => (BLOCK_PHASES as readonly string[]).includes(p);

export default function PhaseBars({ groups, contractors, focus, onFocus }: Props) {
  const byName = new Map(groups.map((g) => [g.name, g]));
  return (
    <ul className="phase-bars">
      {ALL_PHASES.map((name) => {
        const g = byName.get(name);
        if (!g) return null;
        const planned = g.bac ? g.pv / g.bac : 0;
        const actual = g.bac ? g.ev / g.bac : 0;
        const body = (
          <>
            <span className="pb-name">
              {name}
              <small>{contractors.get(name)}</small>
            </span>
            <span
              className="pb-track"
              role="img"
              aria-label={`${pct(actual, 0)} done, ${pct(planned, 0)} planned`}
            >
              <span className="pb-fill" style={{ width: `${actual * 100}%` }} />
              <span className="pb-plan" style={{ left: `${planned * 100}%` }} />
            </span>
            <span className="pb-num">
              {pct(actual, 0)}
              <small>plan {pct(planned, 0)}</small>
            </span>
            <span className="pb-chip">
              {planned > 0.002 ? <Chip value={g.spi} /> : <span className="faint">not started</span>}
            </span>
          </>
        );
        return (
          <li key={name}>
            {isBlockPhase(name) ? (
              <button
                type="button"
                className="pb-row"
                aria-pressed={focus === name}
                onClick={() => onFocus(focus === name ? null : name)}
                title="Colour the 3D site by this trade"
              >
                {body}
              </button>
            ) : (
              <div className="pb-row pb-static">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

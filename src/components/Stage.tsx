import { lazy, Suspense } from 'react';
import type { BlockState, Lens } from '../lib/blocks';
import { BLOCK_PHASES } from '../lib/queries';
import type { SiteProgress } from './Scene';

const Scene = lazy(() => import('./Scene'));

const LENSES: { id: Lens; label: string }[] = [
  { id: 'schedule', label: 'Schedule' },
  { id: 'cost', label: 'Cost' },
  { id: 'progress', label: 'Progress' },
];

interface StageProps {
  states: BlockState[];
  lens: Lens;
  onLens: (l: Lens) => void;
  phase: string | null;
  onPhase: (p: string | null) => void;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  site: SiteProgress;
  transformerLate: boolean;
  intro: boolean;
  week: number;
  maxWeek: number;
  onWeek: (w: number) => void;
  playing: boolean;
  onPlay: () => void;
  dateRange: string;
}

function Legend({ lens }: { lens: Lens }) {
  if (lens === 'progress') {
    return (
      <div className="legend" aria-label="Legend">
        <span>
          <i className="swatch" style={{ background: '#CDD6DA' }} />
          Not started
        </span>
        <span className="ramp" aria-hidden="true" />
        <span>Share of budget earned, 0 to 100%</span>
      </div>
    );
  }
  const word = lens === 'schedule' ? 'schedule' : 'cost';
  return (
    <div className="legend" aria-label="Legend">
      <span>
        <i className="swatch" style={{ background: '#97D3C8' }} />
        On track, {word} index 0.97 and up
      </span>
      <span>
        <i className="swatch" style={{ background: '#F3CF76' }} />
        Watch, 0.90 to 0.97
      </span>
      <span>
        <i className="swatch" style={{ background: '#EE8BA9' }} />
        Behind, under 0.90
      </span>
      <span>
        <i className="swatch" style={{ background: '#CDD6DA' }} />
        Not started
      </span>
    </div>
  );
}

export default function Stage(p: StageProps) {
  return (
    <div className="stage">
      <div className="stage-canvas">
        <Suspense fallback={<div className="stage-loading">Loading the 3D site</div>}>
          <Scene
            states={p.states}
            lens={p.lens}
            selectedId={p.selectedId}
            onSelect={p.onSelect}
            site={p.site}
            transformerLate={p.transformerLate}
            intro={p.intro}
          />
        </Suspense>

        <div className="stage-controls">
          <div className="seg" role="group" aria-label="Colour blocks by">
            {LENSES.map((l) => (
              <button key={l.id} type="button" aria-pressed={p.lens === l.id} onClick={() => p.onLens(l.id)}>
                {l.label}
              </button>
            ))}
          </div>
          <label className="select">
            <span className="visually-hidden">Trade</span>
            <select value={p.phase ?? ''} onChange={(e) => p.onPhase(e.target.value || null)}>
              <option value="">All trades</option>
              {BLOCK_PHASES.map((ph) => (
                <option key={ph} value={ph}>
                  {ph}
                </option>
              ))}
            </select>
          </label>
        </div>

        <Legend lens={p.lens} />
        <p className="stage-hint">Drag to orbit, scroll to zoom, click a block for its packages.</p>
      </div>

      <div className="scrub">
        <button
          type="button"
          className="play"
          onClick={p.onPlay}
          aria-label={p.playing ? 'Pause build-out' : 'Play build-out'}
        >
          {p.playing ? (
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <rect x="2" y="1" width="3.5" height="12" fill="currentColor" />
              <rect x="8.5" y="1" width="3.5" height="12" fill="currentColor" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M3 1 L12 7 L3 13 Z" fill="currentColor" />
            </svg>
          )}
        </button>
        <label className="scrub-range">
          <span className="visually-hidden">Project week</span>
          <input
            type="range"
            min={1}
            max={p.maxWeek}
            step={1}
            value={p.week}
            onChange={(e) => p.onWeek(Number(e.target.value))}
          />
        </label>
        <div className="scrub-read">
          <strong>Week {p.week}</strong>
          <span>{p.dateRange}</span>
        </div>
      </div>
    </div>
  );
}

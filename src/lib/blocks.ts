import { ratio, statusOf, type Status } from './metrics';
import { BLOCK_PHASES, type BlockInfo, type PkgRow } from './queries';

export type Lens = 'schedule' | 'cost' | 'progress';

export interface PhaseDetail {
  phase: string;
  planned: number;
  actual: number;
  spi: number | null;
  bac: number;
}

export interface BlockState {
  info: BlockInfo;
  bac: number;
  pv: number;
  ev: number;
  ac: number;
  spi: number | null;
  cpi: number | null;
  /** Earned share of the budget inside the current filter. */
  progress: number;
  status: Status;
  grading: number;
  piling: number;
  trackers: number;
  modules: number;
  phases: PhaseDetail[];
}

/**
 * One state per block for the chosen week. `phase` narrows the colour to a single
 * trade; the physical build-out in the 3D view always shows real progress.
 */
export function buildBlockStates(
  blocks: BlockInfo[],
  rows: PkgRow[],
  phase: string | null,
  lens: Lens,
): BlockState[] {
  const byBlock = new Map<number, PkgRow[]>();
  for (const r of rows) {
    if (r.block_id == null) continue;
    const list = byBlock.get(r.block_id) ?? [];
    list.push(r);
    byBlock.set(r.block_id, list);
  }

  return blocks.map((info) => {
    const all = byBlock.get(info.id) ?? [];
    const scoped = phase ? all.filter((r) => r.phase === phase) : all;
    let bac = 0;
    let pv = 0;
    let ev = 0;
    let ac = 0;
    for (const r of scoped) {
      bac += r.bac;
      pv += r.bac * r.planned_pct;
      ev += r.bac * r.actual_pct;
      ac += r.ac;
    }
    const spi = ratio(ev, pv);
    const cpi = ratio(ev, ac);
    const started = pv > 1 || ev > 1;
    let status: Status = 'none';
    if (started) {
      if (lens === 'schedule') status = statusOf(spi);
      else if (lens === 'cost') status = statusOf(cpi);
    }
    const pick = (p: string) => all.find((r) => r.phase === p)?.actual_pct ?? 0;
    const phases = BLOCK_PHASES.map((p) => {
      const r = all.find((x) => x.phase === p);
      const planned = r?.planned_pct ?? 0;
      const actual = r?.actual_pct ?? 0;
      return { phase: p as string, planned, actual, spi: ratio(actual, planned), bac: r?.bac ?? 0 };
    });
    return {
      info,
      bac,
      pv,
      ev,
      ac,
      spi,
      cpi,
      progress: bac > 0 ? ev / bac : 0,
      status,
      grading: pick('Grading'),
      piling: pick('Piling'),
      trackers: pick('Trackers'),
      modules: pick('Modules'),
      phases,
    };
  });
}

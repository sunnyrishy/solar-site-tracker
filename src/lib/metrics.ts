import type { GroupRow, PkgRow, SeriesPoint } from './queries';

export type Status = 'none' | 'good' | 'watch' | 'behind';

export const ratio = (a: number, b: number): number | null => (b > 1e-9 ? a / b : null);

/** Thresholds are the usual rule of thumb: 0.97 and up is fine, under 0.90 needs action. */
export function statusOf(index: number | null): Status {
  if (index == null || !isFinite(index)) return 'none';
  if (index >= 0.97) return 'good';
  if (index >= 0.9) return 'watch';
  return 'behind';
}

export const STATUS_LABEL: Record<Status, string> = {
  none: 'not started',
  good: 'on track',
  watch: 'watch',
  behind: 'behind',
};

export function sumGroup(rows: PkgRow[]): { bac: number; pv: number; ev: number; ac: number } {
  let bac = 0;
  let pv = 0;
  let ev = 0;
  let ac = 0;
  for (const r of rows) {
    bac += r.bac;
    pv += r.bac * r.planned_pct;
    ev += r.bac * r.actual_pct;
    ac += r.ac;
  }
  return { bac, pv, ev, ac };
}

/**
 * Earned schedule: the week in the plan where planned value equals the value we
 * have actually earned. If we have earned what the plan said we would have by
 * week 26, and it is week 28, we are about two weeks behind.
 */
export function earnedSchedule(series: SeriesPoint[], ev: number): number {
  let prevWeek = 0;
  let prevPv = 0;
  for (const p of series) {
    if (p.pv >= ev) {
      const span = p.pv - prevPv;
      return span > 0 ? prevWeek + ((ev - prevPv) / span) * (p.week - prevWeek) : p.week;
    }
    prevWeek = p.week;
    prevPv = p.pv;
  }
  return prevWeek;
}

export interface Summary {
  week: number;
  bac: number;
  pv: number;
  ev: number;
  ac: number;
  spi: number | null;
  cpi: number | null;
  /** Schedule index from earned schedule (ES divided by actual time). */
  spit: number | null;
  es: number;
  eac: number;
  vac: number;
  finishWeek: number;
  slipWeeks: number;
}

export function summarize(
  series: SeriesPoint[],
  groups: GroupRow[],
  week: number,
  plannedFinish: number,
): Summary {
  const bac = groups.reduce((s, g) => s + g.bac, 0);
  const pv = groups.reduce((s, g) => s + g.pv, 0);
  const ev = groups.reduce((s, g) => s + g.ev, 0);
  const ac = groups.reduce((s, g) => s + g.ac, 0);
  const cpi = ratio(ev, ac);
  const es = earnedSchedule(series, ev);
  const spit = week > 0 ? es / week : null;
  const finishWeek = spit && spit > 0 ? plannedFinish / spit : plannedFinish;
  const eac = cpi ? bac / cpi : bac;
  return {
    week,
    bac,
    pv,
    ev,
    ac,
    spi: ratio(ev, pv),
    cpi,
    spit,
    es,
    eac,
    vac: bac - eac,
    finishWeek,
    slipWeeks: Math.max(0, finishWeek - plannedFinish),
  };
}

export function riskScore(r: { probability: number; impact: number }): number {
  return r.probability * r.impact;
}

/** Risk status depends on the week you are looking at, so the scrubber stays honest. */
export function riskStatusAt(
  r: { status: string; realized_week: number | null; closed_week: number | null },
  week: number,
): string {
  if (r.closed_week != null && week >= r.closed_week) return 'Closed';
  if (r.realized_week != null && week >= r.realized_week) return 'Realized';
  if (r.status === 'Closed' || r.status === 'Realized') return 'Open';
  return r.status;
}

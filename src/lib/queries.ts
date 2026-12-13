import { one, rows, type Db } from './db';

export const BLOCK_PHASES = [
  'Grading',
  'Piling',
  'Trackers',
  'Modules',
  'DC wiring',
  'Inverter skids',
  'MV collection',
] as const;

export const SITE_PHASES = [
  'Roads and fencing',
  'Substation',
  'Gen-tie line',
  'SCADA and commissioning',
] as const;
export const ALL_PHASES: string[] = [...BLOCK_PHASES, ...SITE_PHASES];

export interface SiteInfo {
  name: string;
  location: string;
  mwac: number;
  mwdc: number;
  week1_date: string;
  planned_finish_week: number;
  as_of_week: number;
  note: string;
}

export interface BlockInfo {
  id: number;
  name: string;
  col: number;
  row: number;
  order_idx: number;
  acres: number;
  shallow_rock: number;
}

export interface PkgRow {
  block_id: number | null;
  phase: string;
  bac: number;
  planned_pct: number;
  actual_pct: number;
  ac: number;
}

export interface SeriesPoint {
  week: number;
  pv: number;
  ev: number | null;
  ac: number | null;
}

export interface GroupRow {
  name: string;
  bac: number;
  pv: number;
  ev: number;
  ac: number;
  spi: number | null;
  cpi: number | null;
}

export interface RfiRow {
  id: string;
  title: string;
  priority: string;
  ball: string;
  opened_week: number;
  due_week: number;
  phase: string;
  block: string | null;
}

export interface RiskRow {
  id: string;
  title: string;
  category: string;
  probability: number;
  impact: number;
  owner: string;
  status: string;
  phase: string | null;
  opened_week: number;
  mitigation: string;
  cost_exposure: number;
  schedule_exposure_days: number;
  realized_week: number | null;
  closed_week: number | null;
}

export interface WeeklySiteRow {
  week: number;
  headcount: number;
  man_hours: number;
  weather_hours_lost: number;
  near_misses: number;
  first_aid: number;
  recordables: number;
}

export const getSite = (db: Db) => one<SiteInfo>(db, 'SELECT * FROM site WHERE id = 1');

export const getCalendar = (db: Db): string[] =>
  rows<{ week_start: string }>(db, 'SELECT week_start FROM calendar ORDER BY week').map((r) => r.week_start);

export const getBlocks = (db: Db) =>
  rows<BlockInfo>(
    db,
    'SELECT id, name, col, row, order_idx, acres, shallow_rock FROM blocks ORDER BY order_idx',
  );

/** Planned value for all 52 weeks, earned value and actual cost up to the latest update. */
export const getSeries = (db: Db) =>
  rows<SeriesPoint>(
    db,
    `SELECT p.week AS week,
            SUM(w.bac * p.planned_pct) AS pv,
            SUM(w.bac * p.actual_pct)  AS ev,
            SUM(p.ac)                  AS ac
     FROM progress p JOIN work_packages w ON w.id = p.wp_id
     GROUP BY p.week ORDER BY p.week`,
  );

export const getPackageRows = (db: Db, week: number) =>
  rows<PkgRow>(
    db,
    `SELECT w.block_id, w.phase, w.bac, p.planned_pct,
            COALESCE(p.actual_pct, 0) AS actual_pct, COALESCE(p.ac, 0) AS ac
     FROM progress p JOIN work_packages w ON w.id = p.wp_id
     WHERE p.week = ?`,
    [week],
  );

export const getPhaseGroups = (db: Db, week: number) =>
  rows<GroupRow>(db, `SELECT phase AS name, bac, pv, ev, ac, spi, cpi FROM v_phase_week WHERE week = ?`, [
    week,
  ]);

export const getContractorGroups = (db: Db, week: number) =>
  rows<GroupRow>(
    db,
    `SELECT contractor AS name, bac, pv, ev, ac, spi, cpi FROM v_contractor_week WHERE week = ?`,
    [week],
  );

export const getPhaseContractors = (db: Db) => {
  const m = new Map<string, string>();
  rows<{ phase: string; name: string }>(
    db,
    `SELECT w.phase AS phase, c.name AS name FROM work_packages w
     JOIN contractors c ON c.id = w.contractor_id GROUP BY w.phase`,
  ).forEach((r) => m.set(r.phase, r.name));
  return m;
};

export const getOpenRfis = (db: Db, week: number) =>
  rows<RfiRow>(
    db,
    `SELECT r.id AS id, r.title AS title, r.priority AS priority, r.ball_in_court AS ball,
            r.opened_week AS opened_week, r.due_week AS due_week, w.phase AS phase, b.name AS block
     FROM rfis r
     JOIN work_packages w ON w.id = r.wp_id
     LEFT JOIN blocks b ON b.id = w.block_id
     WHERE r.opened_week <= ? AND (r.closed_week IS NULL OR r.closed_week > ?)
     ORDER BY r.opened_week, r.id`,
    [week, week],
  );

export const getRisks = (db: Db, week: number) =>
  rows<RiskRow>(db, `SELECT * FROM risks WHERE opened_week <= ? ORDER BY probability * impact DESC, id`, [
    week,
  ]);

export const getWeeklySite = (db: Db, week: number) =>
  rows<WeeklySiteRow>(db, 'SELECT * FROM weekly_site WHERE week <= ? ORDER BY week', [week]);

/** Piling in the shallow-limestone blocks against the rest, for the weekly report. */
export const getRefusalSplit = (db: Db, week: number) =>
  rows<{ shallow: number; pv: number; ev: number; ac: number }>(
    db,
    `SELECT b.shallow_rock AS shallow, SUM(e.pv) AS pv, SUM(e.ev) AS ev, SUM(e.ac) AS ac
     FROM v_earned_value e JOIN blocks b ON b.id = e.block_id
     WHERE e.week = ? AND e.phase = 'Piling' GROUP BY b.shallow_rock`,
    [week],
  );

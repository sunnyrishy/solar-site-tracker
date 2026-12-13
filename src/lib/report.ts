import { idx, longDate, money, pct, shortDate, weekDate } from './format';
import { riskScore, riskStatusAt, type Summary } from './metrics';
import type { GroupRow, RfiRow, RiskRow, SiteInfo, WeeklySiteRow } from './queries';

export interface ReportSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface Report {
  title: string;
  subtitle: string;
  sections: ReportSection[];
  markdown: string;
}

export interface ReportInput {
  site: SiteInfo;
  week: number;
  summary: Summary;
  prev: Summary | null;
  phases: GroupRow[];
  phaseContractor: Map<string, string>;
  risks: RiskRow[];
  rfis: RfiRow[];
  weekly: WeeklySiteRow[];
  refusal: { shallow: number; pv: number; ev: number; ac: number }[];
}

// Which phase has to be underway before another can move. Same rules the data was built with.
const UPSTREAM: Record<string, string> = {
  Piling: 'Grading',
  Trackers: 'Piling',
  Modules: 'Trackers',
  'DC wiring': 'Modules',
};

const firstSentence = (s: string): string => {
  const i = s.indexOf('. ');
  return i === -1 ? s : s.slice(0, i + 1);
};

function movement(now: number | null, before: number | null): string {
  if (now == null || before == null) return '';
  const d = now - before;
  if (Math.abs(d) < 0.005) return 'unchanged from last week';
  return `${d > 0 ? 'up' : 'down'} ${Math.abs(d).toFixed(2)} from last week`;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function buildReport(input: ReportInput): Report {
  const { site, week, summary: s, prev, phases, phaseContractor, rfis, weekly, refusal } = input;
  const start = weekDate(site.week1_date, week);
  const end = weekDate(site.week1_date, week, 6);
  const title = `Weekly progress report, week ${week}`;
  const subtitle = `${site.name}, ${shortDate(start)} to ${longDate(end)}`;

  const risks = input.risks
    .map((r) => ({ ...r, statusNow: riskStatusAt(r, week), score: riskScore(r) }))
    .filter((r) => r.statusNow !== 'Closed');

  const sections: ReportSection[] = [];

  // --- where we stand -----------------------------------------------------
  const complete = s.bac > 0 ? s.ev / s.bac : 0;
  const planned = s.bac > 0 ? s.pv / s.bac : 0;
  const behind = s.spi != null && s.spi < 1;
  const stand: string[] = [];
  stand.push(
    `The site is ${pct(complete)} complete against a plan of ${pct(planned)}. ` +
      `Schedule index is ${idx(s.spi)}${prev ? ` (${movement(s.spi, prev.spi)})` : ''} and cost index is ${idx(s.cpi)}` +
      `${prev ? ` (${movement(s.cpi, prev.cpi)})` : ''}.`,
  );
  if (behind || (s.cpi != null && s.cpi < 1)) {
    const finish = weekDate(site.week1_date, Math.ceil(s.finishWeek));
    stand.push(
      `At the current pace we finish in week ${Math.ceil(s.finishWeek)} (${shortDate(finish)}), ` +
        `${s.slipWeeks.toFixed(1)} weeks after the planned week ${site.planned_finish_week}. ` +
        `Final cost lands near ${money(s.eac)} against a ${money(s.bac)} budget, ` +
        `${money(Math.abs(s.vac))} ${s.vac < 0 ? 'over' : 'under'}.`,
    );
  } else if (s.spi == null) {
    stand.push('Nothing was planned to be finished yet, so there are no indices to report this week.');
  } else {
    stand.push(
      `Both indices are at or above plan, so the forecast still holds: finish in week ${site.planned_finish_week} at about ${money(s.bac)}.`,
    );
  }
  sections.push({ heading: 'Where we stand', paragraphs: stand });

  // --- behind schedule ----------------------------------------------------
  const byPhase = new Map(phases.map((p) => [p.name, p]));
  const laggards = phases
    .map((p) => ({ ...p, sv: p.ev - p.pv }))
    .filter((p) => p.sv < -250_000)
    .sort((a, b) => a.sv - b.sv)
    .slice(0, 3);

  if (laggards.length) {
    const bullets = laggards.map((p) => {
      const who = phaseContractor.get(p.name);
      let line = `${p.name}${who ? ` (${who})` : ''}: ${money(-p.sv)} of work behind plan, schedule index ${idx(p.spi)}.`;
      if (p.name === 'Piling' && refusal.length === 2) {
        const rock = refusal.find((r) => r.shallow === 1);
        const clear = refusal.find((r) => r.shallow === 0);
        if (rock && clear && rock.pv > 0 && clear.pv > 0) {
          line += ` The shallow limestone blocks are at ${idx(rock.ev / rock.pv)} and cost ${idx(rock.ev / rock.ac)}, against ${idx(clear.ev / clear.pv)} and ${idx(clear.ev / clear.ac)} elsewhere.`;
        }
      }
      const up = UPSTREAM[p.name];
      const upRow = up ? byPhase.get(up) : undefined;
      if (upRow && upRow.spi != null && upRow.spi < 0.96) {
        line += ` Some of this is knock-on from ${up.toLowerCase()}, which sits at ${idx(upRow.spi)}.`;
      }
      const linked = risks
        .filter((r) => r.phase === p.name && (r.statusNow === 'Realized' || r.score >= 12))
        .sort((a, b) => b.score - a.score)[0];
      if (linked) line += ` Tracked as ${linked.id}: ${linked.title.toLowerCase()}.`;
      return line;
    });
    sections.push({ heading: 'Where we are losing ground', bullets });
  } else {
    sections.push({
      heading: 'Where we are losing ground',
      paragraphs: ['No work package is more than $250K behind plan this week.'],
    });
  }

  // --- cost ---------------------------------------------------------------
  const costly = phases
    .map((p) => ({ ...p, cv: p.ev - p.ac }))
    .filter((p) => p.cv < -250_000)
    .sort((a, b) => a.cv - b.cv)
    .slice(0, 2);
  const costBullets = costly.map(
    (p) => `${p.name}: spent ${money(p.ac)} for ${money(p.ev)} of work earned, cost index ${idx(p.cpi)}.`,
  );
  const bestCost = phases
    .filter((p) => p.cpi != null && p.cpi > 1.0 && p.ev > 1_000_000)
    .sort((a, b) => (b.cpi ?? 0) - (a.cpi ?? 0))[0];
  if (bestCost)
    costBullets.push(`${bestCost.name} is the one place coming in under budget, at ${idx(bestCost.cpi)}.`);
  if (costBullets.length) sections.push({ heading: 'Cost', bullets: costBullets });

  // --- risks --------------------------------------------------------------
  const hot = risks.filter((r) => r.score >= 15);
  if (hot.length) {
    sections.push({
      heading: 'Risks that need a decision',
      bullets: hot.map(
        (r) =>
          `${r.id}, ${r.title.toLowerCase()}. ${r.statusNow}, owner: ${r.owner}. ` +
          `Exposure ${money(r.cost_exposure)} and up to ${r.schedule_exposure_days} days. ${firstSentence(r.mitigation)}`,
      ),
    });
  }

  // --- RFIs ---------------------------------------------------------------
  const overdue = rfis.filter((r) => r.due_week < week);
  const rfiParas: string[] = [];
  if (rfis.length === 0) {
    rfiParas.push('No open RFIs.');
  } else {
    rfiParas.push(`${plural(rfis.length, 'RFI')} open, ${overdue.length} past due.`);
    const oldest = rfis[0];
    rfiParas.push(
      `The oldest is ${oldest.id}, "${oldest.title}", open ${plural(week - oldest.opened_week, 'week')} and waiting on ${oldest.ball.toLowerCase()}.`,
    );
  }
  sections.push({ heading: 'RFIs', paragraphs: rfiParas });

  // --- safety -------------------------------------------------------------
  const now = weekly.find((w) => w.week === week);
  if (now) {
    const hours = weekly.reduce((a, w) => a + w.man_hours, 0);
    const recordables = weekly.reduce((a, w) => a + w.recordables, 0);
    const trir = hours > 0 ? (recordables * 200_000) / hours : 0;
    sections.push({
      heading: 'Safety',
      paragraphs: [
        `${now.headcount} people on site and ${now.man_hours.toLocaleString('en-US')} hours worked, with ${now.weather_hours_lost.toLocaleString('en-US')} hours lost to weather. ` +
          `${plural(now.near_misses, 'near miss', 'near misses')}, ${plural(now.first_aid, 'first aid case')} and ${plural(now.recordables, 'recordable')} this week.`,
        `Project to date: ${plural(recordables, 'recordable')} over ${hours.toLocaleString('en-US')} hours, a recordable rate of ${trir.toFixed(2)}.`,
      ],
    });
  }

  // --- asks ---------------------------------------------------------------
  const asks: string[] = [];
  hot.slice(0, 3).forEach((r) => asks.push(`${r.owner}: update on ${r.title.toLowerCase()}.`));
  if (overdue.length) {
    const ids = overdue
      .slice(0, 3)
      .map((r) => r.id)
      .join(', ');
    asks.push(`Clear the ${overdue.length} overdue RFIs, oldest first (starting with ${ids}).`);
  }
  if (laggards[0]) {
    const who = phaseContractor.get(laggards[0].name);
    asks.push(`${who ?? 'Contractor'}: a recovery plan for ${laggards[0].name.toLowerCase()}, with dates.`);
  }
  if (asks.length) sections.push({ heading: 'For next week', bullets: asks });

  const markdown = [
    `# ${title}`,
    subtitle,
    '',
    ...sections.flatMap((sec) => [
      `## ${sec.heading}`,
      ...(sec.paragraphs ?? []).flatMap((p) => [p, '']),
      ...(sec.bullets ?? []).map((b) => `- ${b}`),
      ...(sec.bullets ? [''] : []),
    ]),
    '_Synthetic data. Generated from the project database, not written by hand._',
    '',
  ].join('\n');

  return { title, subtitle, sections, markdown };
}

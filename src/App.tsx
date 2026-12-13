import { useEffect, useMemo, useState } from 'react';
import Ledger from './components/Ledger';
import GapChart from './components/GapChart';
import PackageTable from './components/PackageTable';
import PhaseBars from './components/PhaseBars';
import ReportPanel, { ReportActions } from './components/ReportPanel';
import RiskPanel from './components/RiskPanel';
import SCurve from './components/SCurve';
import SqlConsole from './components/SqlConsole';
import Stage from './components/Stage';
import { Section } from './components/ui';
import { buildBlockStates, type Lens } from './lib/blocks';
import { openDb, type Db } from './lib/db';
import { shortDate, weekDate } from './lib/format';
import { riskScore, riskStatusAt, summarize } from './lib/metrics';
import {
  getBlocks,
  getContractorGroups,
  getOpenRfis,
  getPackageRows,
  getPhaseContractors,
  getPhaseGroups,
  getRefusalSplit,
  getRisks,
  getSeries,
  getSite,
  getWeeklySite,
} from './lib/queries';
import { buildReport } from './lib/report';

const REPO_URL = 'https://github.com/sunnyrishy/solar-site-tracker';

export default function App() {
  const [db, setDb] = useState<Db | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    openDb()
      .then(setDb)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (error) {
    return (
      <div className="status" role="alert">
        <h1>The site data did not load</h1>
        <p>{error}</p>
        <p>Reload the page. If it keeps failing, the database file may be missing from the build.</p>
      </div>
    );
  }
  if (!db) {
    return (
      <div className="status" aria-busy="true">
        <h1>Loading site data</h1>
        <p>Opening the project database in your browser.</p>
      </div>
    );
  }
  return <Tracker db={db} />;
}

function Tracker({ db }: { db: Db }) {
  const site = useMemo(() => getSite(db), [db]);
  const blocks = useMemo(() => getBlocks(db), [db]);
  const series = useMemo(() => getSeries(db), [db]);
  const phaseContractor = useMemo(() => getPhaseContractors(db), [db]);
  const maxWeek = site.as_of_week;

  const [week, setWeek] = useState(maxWeek);
  const [lens, setLens] = useState<Lens>('schedule');
  const [phase, setPhase] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const intro = useMemo(
    () =>
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      !new URLSearchParams(window.location.search).has('still'),
    [],
  );

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setWeek((w) => Math.min(w + 1, maxWeek)), 420);
    return () => window.clearInterval(id);
  }, [playing, maxWeek]);

  useEffect(() => {
    if (playing && week >= maxWeek) setPlaying(false);
  }, [playing, week, maxWeek]);

  const pickWeek = (w: number) => {
    setPlaying(false);
    setWeek(w);
  };
  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (week >= maxWeek) setWeek(1);
    setPlaying(true);
  };

  // Everything below is a query against the database for the week on the slider.
  const pkgRows = useMemo(() => getPackageRows(db, week), [db, week]);
  const phaseGroups = useMemo(() => getPhaseGroups(db, week), [db, week]);
  const contractorGroups = useMemo(() => getContractorGroups(db, week), [db, week]);
  const summary = useMemo(
    () => summarize(series, phaseGroups, week, site.planned_finish_week),
    [series, phaseGroups, week, site.planned_finish_week],
  );
  const prevSummary = useMemo(
    () =>
      week > 1 ? summarize(series, getPhaseGroups(db, week - 1), week - 1, site.planned_finish_week) : null,
    [db, series, week, site.planned_finish_week],
  );
  const rfis = useMemo(() => getOpenRfis(db, week), [db, week]);
  const risks = useMemo(() => getRisks(db, week), [db, week]);
  const weekly = useMemo(() => getWeeklySite(db, week), [db, week]);
  const refusal = useMemo(() => getRefusalSplit(db, week), [db, week]);

  const states = useMemo(
    () => buildBlockStates(blocks, pkgRows, phase, lens),
    [blocks, pkgRows, phase, lens],
  );
  const selected = states.find((s) => s.info.id === selectedId) ?? null;

  const sitePct = (p: string) => pkgRows.find((r) => r.block_id == null && r.phase === p)?.actual_pct ?? 0;
  const siteProgress = {
    fence: sitePct('Roads and fencing'),
    substation: sitePct('Substation'),
    gentie: sitePct('Gen-tie line'),
  };
  const transformerLate = risks.some((r) => r.id === 'R01' && riskStatusAt(r, week) === 'Realized');

  const highRisks = risks.filter((r) => riskStatusAt(r, week) !== 'Closed' && riskScore(r) >= 15).length;
  const recordables = weekly.reduce((a, w) => a + w.recordables, 0);
  const hours = weekly.reduce((a, w) => a + w.man_hours, 0);
  const trir = hours > 0 ? (recordables * 200_000) / hours : 0;

  const dateRange = `${shortDate(weekDate(site.week1_date, week))} to ${shortDate(weekDate(site.week1_date, week, 6))}`;

  const report = useMemo(
    () =>
      buildReport({
        site,
        week,
        summary,
        prev: prevSummary,
        phases: phaseGroups,
        phaseContractor,
        risks,
        rfis,
        weekly,
        refusal,
      }),
    [site, week, summary, prevSummary, phaseGroups, phaseContractor, risks, rfis, weekly, refusal],
  );

  return (
    <div className="frame">
      <header className="masthead">
        <div>
          <h1>{site.name}</h1>
          <p>
            Construction tracker for a {site.mwac} MWac solar build in West Texas. It follows earned value,
            risks, RFIs and safety, and writes the weekly report from the data. The site is fictional and so
            is every number here.
          </p>
        </div>
        <nav aria-label="Sections">
          <a href="#site">Site</a>
          <a href="#progress">Progress</a>
          <a href="#packages">Packages</a>
          <a href="#risks">Risks</a>
          <a href="#report">Report</a>
          <a href="#sql">SQL</a>
        </nav>
      </header>

      <main>
        <div className="stage-wrap" id="site">
          <Stage
            states={states}
            lens={lens}
            onLens={setLens}
            phase={phase}
            onPhase={setPhase}
            selectedId={selectedId}
            onSelect={setSelectedId}
            site={siteProgress}
            transformerLate={transformerLate}
            intro={intro}
            week={week}
            maxWeek={maxWeek}
            onWeek={pickWeek}
            playing={playing}
            onPlay={togglePlay}
            dateRange={dateRange}
          />
          <Ledger
            site={site}
            week={week}
            dateRange={dateRange}
            summary={summary}
            rfis={rfis}
            highRisks={highRisks}
            recordables={recordables}
            trir={trir}
            selected={selected}
            onClear={() => setSelectedId(null)}
          />
        </div>

        <Section
          id="progress"
          title="Progress against plan"
          blurb="Planned, earned and spent, then how far along each trade is. Click a trade to colour the 3D site by it."
        >
          <div className="progress-grid">
            <div className="charts">
              <SCurve
                series={series}
                week={week}
                maxWeek={maxWeek}
                plannedFinish={site.planned_finish_week}
                summary={summary}
                onWeek={pickWeek}
              />
              <GapChart series={series} week={week} maxWeek={maxWeek} />
            </div>
            <div>
              <PhaseBars
                groups={phaseGroups}
                contractors={phaseContractor}
                focus={phase}
                onFocus={(p) => {
                  setPhase(p);
                  if (p)
                    document.getElementById('site')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              />
            </div>
          </div>
        </Section>

        <Section
          id="packages"
          title="Where the money and time went"
          blurb="Each row is a roll-up of work packages. A gap below zero means behind plan or over budget."
        >
          <PackageTable
            phases={phaseGroups}
            contractors={contractorGroups}
            phaseContractor={phaseContractor}
          />
        </Section>

        <Section
          id="risks"
          title="Risk register"
          blurb="Probability times impact, 1 to 5 each. Open one to see what is being done about it."
        >
          <RiskPanel risks={risks} week={week} />
        </Section>

        <Section
          id="report"
          title="Weekly report"
          blurb={`Written from the data for week ${week}. Move the slider and it rewrites itself.`}
          actions={<ReportActions report={report} week={week} />}
        >
          <ReportPanel report={report} />
        </Section>

        <Section
          id="sql"
          title="Ask the database"
          blurb="Everything above is a query. The database runs in your browser and the console is read-only, so go ahead and poke around."
        >
          <SqlConsole db={db} />
        </Section>
      </main>

      <footer className="titleblock">
        <div>
          <span>Project</span>
          <strong>{site.name}</strong>
          <small>
            {site.mwac} MWac, {site.mwdc} MWdc, {site.location}
          </small>
        </div>
        <div>
          <span>Data</span>
          <strong>Synthetic</strong>
          <small>Invented for this demo. Not from any company's records.</small>
        </div>
        <div>
          <span>Drawn by</span>
          <strong>Sunny Rishy Vardhan</strong>
          <small>React, three.js and SQLite running in the browser</small>
        </div>
        <div>
          <span>Source</span>
          <strong>
            <a href={REPO_URL}>github.com/sunnyrishy/solar-site-tracker</a>
          </strong>
          <small>Data generator included, seeded so it is repeatable</small>
        </div>
      </footer>
    </div>
  );
}

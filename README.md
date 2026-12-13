# Mesquite Flats Solar, a construction tracker

**Live demo:** https://solar-site-tracker.vercel.app

A working model of how I would track a utility-scale solar build. It follows schedule and cost by trade and by block, shows a 3D model of the site that fills in as you move through the construction weeks, keeps a risk register and an RFI log, and writes the weekly progress report from the data.

I made it after reading a job description for a construction technical project engineer on renewable projects. A big part of that job is building the tools that track execution (SQL, dashboards, reporting), and I wanted to show how I would approach that part instead of only describing it.

**Everything in here is synthetic.** The site, the contractors, the numbers and the incidents are invented. It is not based on any real project or any company's records.

## What is in it

- **3D site.** 40 blocks of 5 MWac each, built row by row. Drag the week slider (or press play) and you watch piles, torque tubes and modules go in. Colour the blocks by schedule index, cost index or progress, and narrow it to one trade. Click a block to see its packages.
- **Earned value.** Planned, earned and actual cost, schedule and cost indexes, forecast cost and a forecast finish, by trade and by contractor.
- **Risk register.** A probability and impact matrix, owners, exposure in dollars and days, and what is being done about each one.
- **Weekly report.** A short plain-language report for whichever week is on the slider: where we stand, where we are losing ground, cost, risks that need a decision, RFIs, safety and asks for next week. Copy it or download it as Markdown.
- **SQL console.** The whole dataset is a SQLite file that runs in the browser through sql.js. The console is read-only and comes with a few queries to start from.

## Run it

```bash
npm install
npm run dev
```

Then open the address Vite prints. To rebuild the dataset:

```bash
npm run data      # python3 scripts/generate_data.py, needs only the standard library
```

The generator is seeded, so it produces the same database every time. `npm run build` makes a static site in `dist/`. A GitHub Actions workflow in `.github/workflows` publishes it to GitHub Pages (set Pages to deploy from GitHub Actions in the repo settings).

## How the numbers work

Each work package has a budget, a planned percent complete for every week, and an actual percent complete and cost up to the latest update (week 28 of 52).

- Planned value (PV) is budget times planned percent. Earned value (EV) is budget times actual percent. Actual cost (AC) is what was spent.
- Schedule index is EV divided by PV. Cost index is EV divided by AC. At or above 0.97 shows as on track, 0.90 to 0.97 as watch, below 0.90 as behind.
- Forecast cost is the budget divided by the cost index. It assumes the rest of the job costs what the work so far has cost.
- Forecast finish uses earned schedule: find the week in the plan where planned value equals the value earned so far, divide that by the current week, and divide the planned finish by the result. It is a rule of thumb, not a replacement for a re-baselined schedule.

All of it is computed from SQL views in the database (`v_earned_value`, `v_site_week`, `v_phase_week`, `v_contractor_week`), so you can reproduce any figure in the console.

## The story in the data

The generator builds a few problems in on purpose, so there is something to find:

- Blocks C1 to D3 sit on shallow limestone. Piling there runs slow and costs more, and the delay carries into trackers and modules downstream.
- The module crew started fast but has been paying overtime, so cost is up.
- The main power transformer is late, which holds the substation back.
- Two rain events and a labor squeeze on the electrical crew cost everyone some days.

## Limits

- It is not connected to Procore or any other system. The tables follow the shape of that kind of data (packages, RFIs, daily site stats), but nothing is imported.
- The dataset is a snapshot at week 28. There is no editing or live data entry.
- The risk statuses and the report wording are rule-based. They read well because the data was built to have a story, and a real project would need the rules tuned.

## Layout

```
scripts/generate_data.py   builds public/site.db
src/lib/                   SQL queries, earned value maths, the report writer
src/components/            3D scene, charts, tables, risk panel, SQL console
```

Built with React, TypeScript, Vite, three.js (through react-three-fiber) and sql.js.

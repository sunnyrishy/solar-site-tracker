#!/usr/bin/env python3
"""
Builds public/site.db, the dataset behind the tracker.

None of this is real. The site, contractors, numbers and incidents are invented
so the dashboard has something realistic to chew on. The generator is seeded, so
running it twice gives the same database.

    python3 scripts/generate_data.py

The story baked into the data (so the dashboard has something to find):
  * Blocks C1-D3 sit on shallow limestone. Piling there runs slow and costs more
    because of pre-drilling, and the delay ripples into trackers and modules.
  * The module crew started fast but has been burning overtime, so cost is up.
  * The main power transformer is late, which caps substation progress.
  * Two rain events (weeks 12 to 14, week 22) and a labor squeeze on the
    electrical crew (weeks 18 to 24) cost everyone some days.
"""
import datetime
import math
import os
import random
import sqlite3

SEED = 20261212
AS_OF = 28
PLANNED_FINISH = 52
WEEK1 = datetime.date(2026, 4, 6)  # a Monday

OUT = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "public", "site.db"))

rng = random.Random(SEED)

# --------------------------------------------------------------------------
# Static setup
# --------------------------------------------------------------------------

CONTRACTORS = [
    (1, "Caliche Earthworks", "Civil and roads"),
    (2, "Ironwell Piling", "Foundations"),
    (3, "Meridian Tracker Crews", "Tracker install"),
    (4, "Brightline Module Crews", "Module install"),
    (5, "Cobalt Electrical", "DC, inverters, MV collection"),
    (6, "Highline Substation Group", "Substation and gen-tie"),
    (7, "Prairie Controls", "SCADA and commissioning"),
]

# phase, contractor, first start week, weeks per block, stagger per block, budget per block
BLOCK_PHASES = [
    ("Grading", 1, 1.0, 4.0, 0.70, 380_000),
    ("Piling", 2, 3.0, 4.0, 0.70, 520_000),
    ("Trackers", 3, 5.0, 4.0, 0.70, 760_000),
    ("Modules", 4, 7.0, 5.0, 0.70, 1_650_000),
    ("DC wiring", 5, 9.0, 4.0, 0.70, 410_000),
    ("Inverter skids", 5, 12.0, 3.0, 0.70, 560_000),
    ("MV collection", 5, 11.0, 5.0, 0.70, 330_000),
]

# phase -> (predecessor phase, how much of the predecessor must be done first)
DEPENDS = {
    "Piling": ("Grading", 0.10),
    "Trackers": ("Piling", 0.15),
    "Modules": ("Trackers", 0.15),
    "DC wiring": ("Modules", 0.25),
    "Inverter skids": ("Grading", 0.50),
    "MV collection": ("Grading", 0.40),
}

# phase, contractor, start week, end week, budget
SITE_PACKAGES = [
    ("Roads and fencing", 1, 2.0, 30.0, 4_200_000),
    ("Substation", 6, 6.0, 40.0, 12_500_000),
    ("Gen-tie line", 6, 10.0, 34.0, 5_600_000),
    ("SCADA and commissioning", 7, 30.0, 51.0, 3_400_000),
]

COLS = 8
ROWS = 5
COL_LETTERS = "ABCDEFGH"

# Productivity against plan, and cost against budget, by contractor.
PRODUCTIVITY = {1: 0.98, 2: 0.93, 3: 0.95, 4: 1.03, 5: 0.95, 6: 0.90, 7: 1.0}
COST_FACTOR = {1: 1.03, 2: 1.06, 3: 0.97, 4: 1.10, 5: 1.02, 6: 1.04, 7: 1.0}

RAIN = {12: 0.45, 13: 0.60, 14: 0.90, 22: 0.70, 23: 0.85}
HEAT_WEEKS = range(20, 28)
LABOR_SQUEEZE = range(18, 25)  # electrical crew short on hands
TRANSFORMER_ARRIVES = 33
SUBSTATION_CAP_UNTIL_ARRIVAL = 0.58

# Blocks sitting on shallow limestone (col index, row index)
REFUSAL_ZONE = {(c, r) for c in (2, 3) for r in (0, 1, 2)}


def planned_pct(week, start, end):
    t = (week - start) / (end - start)
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def week_start(week):
    return WEEK1 + datetime.timedelta(days=7 * (week - 1))


# --------------------------------------------------------------------------
# Build the structure
# --------------------------------------------------------------------------

def build_blocks():
    """40 blocks. Construction starts at the substation (east) and works west."""
    order = []
    for k, c in enumerate(reversed(range(COLS))):
        rows = list(range(ROWS))
        if k % 2:
            rows.reverse()
        for r in rows:
            order.append((c, r))
    blocks = []
    for idx, (c, r) in enumerate(order):
        blocks.append({
            "id": idx + 1,
            "name": f"{COL_LETTERS[c]}{r + 1}",
            "col": c,
            "row": r,
            "order_idx": idx,
            "mwac": 5.0,
            "acres": round(rng.uniform(31.5, 34.5), 1),
            "refusal": (c, r) in REFUSAL_ZONE,
        })
    return blocks


def build_packages(blocks):
    pkgs = []
    wid = 1
    for b in blocks:
        for phase, cid, first, dur, stagger, bac in BLOCK_PHASES:
            start = first + stagger * b["order_idx"]
            pkgs.append({
                "id": wid, "block_id": b["id"], "phase": phase, "contractor_id": cid,
                "bac": bac, "start": round(start, 2), "end": round(start + dur, 2),
            })
            wid += 1
    for phase, cid, start, end, bac in SITE_PACKAGES:
        pkgs.append({
            "id": wid, "block_id": None, "phase": phase, "contractor_id": cid,
            "bac": bac, "start": start, "end": end,
        })
        wid += 1
    return pkgs


# --------------------------------------------------------------------------
# Simulate what actually happened, week by week
# --------------------------------------------------------------------------

def simulate(blocks, pkgs):
    by_block_phase = {(p["block_id"], p["phase"]): p for p in pkgs if p["block_id"]}
    block_by_id = {b["id"]: b for b in blocks}
    actual = {p["id"]: 0.0 for p in pkgs}
    cost = {p["id"]: 0.0 for p in pkgs}
    rows = []  # (week, wp_id, planned, actual, ac)
    phase_order = [bp[0] for bp in BLOCK_PHASES]

    for w in range(1, PLANNED_FINISH + 1):
        if w > AS_OF:
            for p in pkgs:
                rows.append((w, p["id"], planned_pct(w, p["start"], p["end"]), None, None))
            continue

        weather = RAIN.get(w, 1.0)
        heat = 0.96 if w in HEAT_WEEKS else 1.0

        # block packages first, in dependency order, then site packages
        ordered = []
        for b in blocks:
            for ph in phase_order:
                ordered.append(by_block_phase[(b["id"], ph)])
        ordered += [p for p in pkgs if p["block_id"] is None]

        for p in ordered:
            pl_now = planned_pct(w, p["start"], p["end"])
            pl_prev = planned_pct(w - 1, p["start"], p["end"])
            act = actual[p["id"]]
            cid = p["contractor_id"]
            phase = p["phase"]
            blk = block_by_id.get(p["block_id"]) if p["block_id"] else None

            rate = pl_now - pl_prev
            if pl_now >= 0.999 and act < 1.0:
                rate = max(rate, 0.06)  # tail work keeps going after the planned end

            # what is physically allowed right now
            cap = 1.0
            if phase in DEPENDS:
                pred_phase, lag = DEPENDS[phase]
                pred = actual[by_block_phase[(p["block_id"], pred_phase)]["id"]]
                cap = 1.0 if pred >= 0.999 else max(0.0, pred - lag)
            if phase == "Substation" and w < TRANSFORMER_ARRIVES:
                cap = min(cap, SUBSTATION_CAP_UNTIL_ARRIVAL)
            if phase == "Gen-tie line" and w < 14:
                cap = 0.0  # easement dispute held up the first structures

            prod = PRODUCTIVITY[cid] * rng.gauss(1.0, 0.05)
            if phase != "SCADA and commissioning":
                prod *= weather * heat
            if phase == "Piling" and blk and blk["refusal"]:
                prod *= 0.60
            if cid == 4 and w <= 18:
                prod *= 1.10  # module crew came out of the gate fast
            if cid == 5 and w in LABOR_SQUEEZE:
                prod *= 0.72

            delta = rate * prod
            if pl_now - act > 0.05:
                delta *= 1.12  # crews push to recover
            new = min(1.0, act + delta, cap)
            new = max(new, act)
            moved = new - act

            cf = COST_FACTOR[cid] * rng.gauss(1.0, 0.025)
            if phase == "Piling" and blk and blk["refusal"]:
                cf *= 1.35  # pre-drilling through limestone
            if cid == 4 and w > 14:
                cf *= 1.04  # overtime
            if cid == 5 and w in LABOR_SQUEEZE:
                cf *= 1.12
            if phase == "Substation":
                cf *= 1.03

            spend = p["bac"] * moved * cf
            # crews waiting on a predecessor still cost money
            if rate > 0.01 and moved < 0.5 * rate and pl_now > 0.0 and pl_now < 0.999:
                spend += p["bac"] * 0.0025
            cost[p["id"]] += spend
            actual[p["id"]] = new

            rows.append((w, p["id"], pl_now, new, cost[p["id"]]))

    return rows


# --------------------------------------------------------------------------
# Everything else: risks, RFIs, weekly site stats
# --------------------------------------------------------------------------

RISKS = [
    # id, title, category, P, I, owner, status, wp phase, opened, mitigation, $ exposure, days exposure
    ("R01", "Main power transformer delivery has slipped", "Supply chain", 5, 5,
     "Procurement lead", "Realized", "Substation", 9,
     "Weekly calls with the factory, pricing out a temporary rental unit, holding the energization window with the utility.",
     1_800_000, 35),
    ("R02", "Pile refusal on shallow limestone in blocks C1 to D3", "Geotechnical", 5, 4,
     "Construction manager", "Realized", "Piling", 17,
     "Pre-drilling with a second rig, revised embedment criteria approved by the engineer of record.",
     2_400_000, 21),
    ("R03", "Utility outage window for tie-in could move", "Interconnection", 3, 5,
     "Interconnection manager", "Open", "Gen-tie line", 6,
     "Written confirmation of the weeks 44 to 46 window requested. Backup window not yet offered.",
     900_000, 28),
    ("R04", "Electrician availability against oilfield demand", "Labor", 4, 4,
     "Contractor PM, Cobalt", "Mitigating", "DC wiring", 15,
     "Travel crews booked through week 36, per diem raised, second shift on blocks closest to the substation.",
     650_000, 14),
    ("R05", "Arroyo crossings washing out after storms", "Weather", 3, 3,
     "Site superintendent", "Mitigating", "Roads and fencing", 11,
     "Low-water crossings upgraded, culverts added at two locations, haul routes reviewed before each forecast storm.",
     220_000, 6),
    ("R06", "Module shipment held at port inspection", "Supply chain", 3, 4,
     "Procurement lead", "Open", "Modules", 20,
     "Broker engaged, two lots re-routed, buffer stock of three weeks kept on site.",
     480_000, 12),
    ("R07", "Raptor nesting survey limits clearing in the north rows", "Environmental", 2, 3,
     "Environmental lead", "Closed", "Grading", 3,
     "Survey completed and cleared in week 8. No further restriction.",
     60_000, 3),
    ("R08", "Copper price escalation on MV cable", "Commercial", 3, 3,
     "Commercial manager", "Open", "MV collection", 12,
     "Price hold requested to week 40, partial purchase made. Remaining exposure is the last 30 percent of cable.",
     310_000, 0),
    ("R09", "High wind stow events delaying module install", "Weather", 3, 2,
     "Site superintendent", "Open", "Modules", 14,
     "Anemometer alerts tied to crew call-outs, install sequence moved to sheltered rows when gusts are forecast.",
     90_000, 5),
    ("R10", "Landowner access dispute at gen-tie structure 22", "Land", 4, 3,
     "Land manager", "Mitigating", "Gen-tie line", 10,
     "Land agent meeting scheduled, alternate pole location surveyed as a fallback.",
     340_000, 18),
    ("R11", "Heat illness on exposed rows during summer weeks", "Safety", 4, 3,
     "Safety manager", "Mitigating", None, 19,
     "Shade and water stations at each block, adjusted shift hours, supervisor check-ins every two hours.",
     0, 0),
    ("R12", "Late design changes to the inverter skid pad", "Design", 2, 3,
     "Owner's engineer", "Open", "Inverter skids", 22,
     "Design freeze date set for week 31, all pending changes going through one weekly review.",
     120_000, 7),
]

CLOSED_WEEK = {"R07": 8}
REALIZED_WEEK = {"R01": 23, "R02": 20}

RFI_TITLES = {
    "Grading": ["Drainage swale grade at {b}", "Cut and fill balance near arroyo crossing", "Topsoil stockpile location for {b}"],
    "Piling": ["Embedment criteria in refusal zone", "Pile height tolerance at {b}", "Pre-drill spec for limestone at {b}"],
    "Trackers": ["Row-end clearance to fence at {b}", "Drive motor cable routing", "Torque tube splice location"],
    "Modules": ["Module label mismatch against approved bill of materials", "Damaged glass on delivery lot", "Stringing layout change at {b}"],
    "DC wiring": ["Combiner box location conflicts with pile at {b}", "Cable tray support spacing", "String fuse rating on drawing set"],
    "Inverter skids": ["Skid pad rebar spacing", "Grounding grid connection detail at {b}", "Conduit stub-up locations"],
    "MV collection": ["Trench depth at road crossing near {b}", "Splice enclosure type", "Duct bank crossing a buried pipeline"],
    "Substation": ["Transformer foundation anchor bolt pattern", "Control house HVAC load", "Relay settings handoff"],
    "Gen-tie line": ["Pole 14 foundation depth", "Landowner access at structure 22", "Conductor sag at the highway crossing"],
    "Roads and fencing": ["Gate location at north entrance", "Fence line offset at the arroyo"],
}
BALL_IN_COURT = ["Engineer of record", "Owner's engineer", "Contractor", "Geotech", "Manufacturer"]


def make_rfis(pkgs, blocks):
    block_by_id = {b["id"]: b for b in blocks}
    weights = []
    for p in pkgs:
        wgt = 1.0
        if p["phase"] in ("Piling", "Substation", "Modules", "Inverter skids"):
            wgt = 2.0
        if p["phase"] in ("Gen-tie line", "Roads and fencing", "SCADA and commissioning"):
            wgt = 3.0
        if p["start"] > AS_OF - 1:
            wgt = 0.0  # nobody writes RFIs against work that has not started
        weights.append(wgt)
    rfis = []
    for i in range(1, 37):
        p = rng.choices(pkgs, weights=weights, k=1)[0]
        opened = rng.randint(max(1, int(p["start"]) - 1), AS_OF)
        blk = block_by_id.get(p["block_id"])
        title = rng.choice(RFI_TITLES[p["phase"]]).format(b=blk["name"] if blk else "site")
        priority = rng.choices(["Low", "Normal", "High"], weights=[2, 5, 3])[0]
        due = opened + (2 if priority == "High" else 3 if priority == "Normal" else 5)
        closed = opened + max(0, int(rng.gauss(2.5 if priority == "High" else 4, 2.5)))
        if closed > AS_OF or rng.random() < 0.12:
            closed = None
        rfis.append({
            "id": f"RFI-{100 + i}", "title": title, "wp_id": p["id"], "opened": opened,
            "due": due, "closed": closed, "priority": priority,
            "ball": rng.choice(BALL_IN_COURT),
        })
    # a few old ones still sitting open, since that is what real logs look like
    for r in rfis[:3]:
        r["closed"] = None
        r["opened"] = min(r["opened"], AS_OF - 6)
        r["due"] = r["opened"] + 3
    return rfis


def make_weekly_site(rows, pkgs):
    """Headcount follows how much money was spent that week."""
    bac = {p["id"]: p["bac"] for p in pkgs}
    spend = {}
    prev = {}
    for (w, wid, pl, act, ac) in rows:
        if act is None:
            continue
        spend[w] = spend.get(w, 0.0) + (ac - prev.get(wid, 0.0))
        prev[wid] = ac
    peak = max(spend.values())
    out = []
    recordable_weeks = {9, 17, 25}
    for w in range(1, AS_OF + 1):
        head = int(round(28 + 300 * (spend[w] / peak) ** 0.9 + rng.gauss(0, 6)))
        weather_loss_share = 1.0 - RAIN.get(w, 1.0)
        hours = int(head * 50 * (1 - weather_loss_share * 0.8))
        lost = int(head * 50 * weather_loss_share * 0.8)
        near = max(0, int(rng.gauss(2.2, 1.4) + (1 if head > 250 else 0)))
        first_aid = max(0, int(rng.gauss(1.0, 1.0) + (2 if w in HEAT_WEEKS else 0)))
        rec = 1 if w in recordable_weeks else 0
        out.append((w, head, hours, lost, near, first_aid, rec))
    return out


# --------------------------------------------------------------------------
# Write the database
# --------------------------------------------------------------------------

SCHEMA = """
CREATE TABLE site (
  id INTEGER PRIMARY KEY, name TEXT, location TEXT, mwac REAL, mwdc REAL,
  week1_date TEXT, planned_finish_week INTEGER, as_of_week INTEGER, note TEXT
);
CREATE TABLE calendar (week INTEGER PRIMARY KEY, week_start TEXT);
CREATE TABLE contractors (id INTEGER PRIMARY KEY, name TEXT, trade TEXT);
CREATE TABLE blocks (
  id INTEGER PRIMARY KEY, name TEXT, col INTEGER, row INTEGER, order_idx INTEGER,
  mwac REAL, acres REAL, shallow_rock INTEGER
);
CREATE TABLE work_packages (
  id INTEGER PRIMARY KEY, block_id INTEGER REFERENCES blocks(id), phase TEXT,
  contractor_id INTEGER REFERENCES contractors(id), bac REAL,
  planned_start REAL, planned_end REAL
);
CREATE TABLE progress (
  week INTEGER, wp_id INTEGER REFERENCES work_packages(id),
  planned_pct REAL, actual_pct REAL, ac REAL,
  PRIMARY KEY (week, wp_id)
);
CREATE TABLE risks (
  id TEXT PRIMARY KEY, title TEXT, category TEXT, probability INTEGER, impact INTEGER,
  owner TEXT, status TEXT, phase TEXT, opened_week INTEGER, mitigation TEXT,
  cost_exposure REAL, schedule_exposure_days INTEGER,
  realized_week INTEGER, closed_week INTEGER
);
CREATE TABLE rfis (
  id TEXT PRIMARY KEY, title TEXT, wp_id INTEGER REFERENCES work_packages(id),
  opened_week INTEGER, due_week INTEGER, closed_week INTEGER,
  priority TEXT, ball_in_court TEXT
);
CREATE TABLE weekly_site (
  week INTEGER PRIMARY KEY, headcount INTEGER, man_hours INTEGER,
  weather_hours_lost INTEGER, near_misses INTEGER, first_aid INTEGER, recordables INTEGER
);

CREATE VIEW v_earned_value AS
SELECT p.week, w.id AS wp_id, w.block_id, w.phase, w.contractor_id, w.bac,
       w.bac * p.planned_pct AS pv,
       w.bac * p.actual_pct  AS ev,
       p.ac                  AS ac
FROM progress p JOIN work_packages w ON w.id = p.wp_id
WHERE p.actual_pct IS NOT NULL;

CREATE VIEW v_site_week AS
SELECT week, SUM(pv) AS pv, SUM(ev) AS ev, SUM(ac) AS ac,
       SUM(ev) / NULLIF(SUM(pv), 0) AS spi,
       SUM(ev) / NULLIF(SUM(ac), 0) AS cpi
FROM v_earned_value GROUP BY week;

CREATE VIEW v_phase_week AS
SELECT week, phase, SUM(bac) AS bac, SUM(pv) AS pv, SUM(ev) AS ev, SUM(ac) AS ac,
       SUM(ev) / NULLIF(SUM(pv), 0) AS spi,
       SUM(ev) / NULLIF(SUM(ac), 0) AS cpi
FROM v_earned_value GROUP BY week, phase;

CREATE VIEW v_contractor_week AS
SELECT e.week, c.name AS contractor, SUM(e.bac) AS bac, SUM(e.pv) AS pv, SUM(e.ev) AS ev, SUM(e.ac) AS ac,
       SUM(e.ev) / NULLIF(SUM(e.pv), 0) AS spi,
       SUM(e.ev) / NULLIF(SUM(e.ac), 0) AS cpi
FROM v_earned_value e JOIN contractors c ON c.id = e.contractor_id
GROUP BY e.week, c.name;
"""


def main():
    blocks = build_blocks()
    pkgs = build_packages(blocks)
    rows = simulate(blocks, pkgs)
    rfis = make_rfis(pkgs, blocks)
    weekly = make_weekly_site(rows, pkgs)

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    if os.path.exists(OUT):
        os.remove(OUT)
    con = sqlite3.connect(OUT)
    con.executescript(SCHEMA)

    con.execute(
        "INSERT INTO site VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)",
        ("Mesquite Flats Solar", "West Texas (fictional site)", 200.0, 262.0,
         WEEK1.isoformat(), PLANNED_FINISH, AS_OF,
         "Synthetic data. Not a real project and not based on any company's records."),
    )
    con.executemany("INSERT INTO calendar VALUES (?, ?)",
                    [(w, week_start(w).isoformat()) for w in range(1, PLANNED_FINISH + 1)])
    con.executemany("INSERT INTO contractors VALUES (?, ?, ?)", CONTRACTORS)
    con.executemany(
        "INSERT INTO blocks VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [(b["id"], b["name"], b["col"], b["row"], b["order_idx"], b["mwac"], b["acres"], int(b["refusal"]))
         for b in blocks],
    )
    con.executemany(
        "INSERT INTO work_packages VALUES (?, ?, ?, ?, ?, ?, ?)",
        [(p["id"], p["block_id"], p["phase"], p["contractor_id"], p["bac"], p["start"], p["end"]) for p in pkgs],
    )
    con.executemany(
        "INSERT INTO progress VALUES (?, ?, ?, ?, ?)",
        [(w, wid, round(pl, 5), None if a is None else round(a, 5), None if c is None else round(c, 2))
         for (w, wid, pl, a, c) in rows],
    )
    con.executemany(
        "INSERT INTO risks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [(*r, REALIZED_WEEK.get(r[0]), CLOSED_WEEK.get(r[0])) for r in RISKS],
    )
    con.executemany(
        "INSERT INTO rfis VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [(r["id"], r["title"], r["wp_id"], r["opened"], r["due"], r["closed"], r["priority"], r["ball"]) for r in rfis],
    )
    con.executemany("INSERT INTO weekly_site VALUES (?, ?, ?, ?, ?, ?, ?)", weekly)
    con.commit()

    # quick sanity print
    bac = con.execute("SELECT SUM(bac) FROM work_packages").fetchone()[0]
    pv, ev, ac, spi, cpi = con.execute(
        "SELECT pv, ev, ac, spi, cpi FROM v_site_week WHERE week = ?", (AS_OF,)).fetchone()
    print(f"packages: {len(pkgs)}  blocks: {len(blocks)}  budget: ${bac/1e6:.1f}M")
    print(f"week {AS_OF}: planned {pv/bac:.1%}  earned {ev/bac:.1%}  SPI {spi:.2f}  CPI {cpi:.2f}  cost ${ac/1e6:.1f}M")
    for row in con.execute(
        "SELECT phase, ROUND(spi,2), ROUND(cpi,2) FROM v_phase_week WHERE week=? ORDER BY spi", (AS_OF,)):
        print("  ", row)
    con.execute("VACUUM")
    con.close()
    print("wrote", OUT, os.path.getsize(OUT) // 1024, "KB")


if __name__ == "__main__":
    main()

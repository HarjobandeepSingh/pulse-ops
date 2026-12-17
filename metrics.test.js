import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clean } from "./clean.js";
import { compare, summarize, elevatedRun } from "./public/metrics.js";

const raw = JSON.parse(readFileSync("service-usage.json"));
const { rows, days, services, issues } = clean(raw);
const byService = (name) => rows.filter((r) => r.service === name);
test("sorts without mutating input, collapses exact duplicates", () => {
  assert.equal(raw.length, 241);
  assert.equal(days.length, 30);
  assert.equal(services.length, 8);
  assert.equal(rows.length, 238);
  assert.equal(issues.length, 8);
  assert.equal(
    byService("payments-api").filter((r) => r.date === "2026-10-12").length,
    1,
  );
  assert.deepEqual(
    byService("ledger").map((r) => r.date),
    days,
  );
  assert.ok(raw.some((r) => r.service === "Payments-API"));
});
test("conflicting casing does not overwrite or fabricate an observation", () => {
  const partial = rows.filter((r) => r.date === "2026-10-19");
  assert.equal(partial.length, 6);
  assert.ok(
    !partial.some((r) => ["payments-api", "web-gateway"].includes(r.service)),
  );
  assert.equal(
    compare(byService("payments-api"), days[23], days[29]).change,
    null,
  );
});
test("invalid fields do not erase valid counts", () => {
  assert.equal(rows.filter((r) => r.p95_ms === null).length, 2);
  const search = byService("search")[8];
  assert.equal(search.cost_usd, null);
  assert.equal(search.requests, 273809);
  assert.equal(summarize([search]).cost, null);
});
test("weighted rates and empty denominators", () => {
  const row = rows[0];
  assert.equal(
    summarize([
      { ...row, requests: 10, errors: 2 },
      { ...row, requests: 90, errors: 0 },
    ]).rate,
    2,
  );
  assert.equal(summarize([{ ...row, requests: 0, errors: 0 }]).rate, null);
  assert.equal(summarize([]).requests, null);
});
test("latest week matches independent sums and flags only search", () => {
  const stats = summarize(rows.filter((r) => r.date >= days[23]));
  assert.equal(stats.requests, 10454127);
  assert.equal(stats.errors, 62655);
  assert.equal(stats.cost, 3974.71);
  const week = (name) => compare(byService(name), days[23], days[29]);
  assert.deepEqual(
    services.filter((s) => week(s).alert),
    ["search"],
  );
  assert.equal(week("search").now.latency, 1102);
  assert.equal(week("search").before.latency, 264);
});

test("a sustained rise can predate the filter and cannot cross a missing day or tie", () => {
  const history = byService("search");
  assert.deepEqual(elevatedRun(history, days[29]), {
    start: "2026-10-21",
    days: 10,
  });
  assert.deepEqual(elevatedRun(history, days[23]), {
    start: "2026-10-21",
    days: 4,
  });
  assert.equal(elevatedRun(history.slice(0, -1), days[29]), null);
  const flat = history.map((r) => ({ ...r, errors: 1, requests: 100 }));
  assert.equal(elevatedRun(flat, days[29]), null);
  const gap = history.filter((r) => r.date !== days[28]);
  assert.equal(elevatedRun(gap, days[29]).days, 1);
});

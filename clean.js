import { calendar } from "./public/metrics.js";

export function clean(input) {
  const groups = new Map();
  const issues = [];
  const services = new Set();
  const dates = [];
  const issue = (r, note) =>
    issues.push({ date: r.date, service: r.service, note });
  for (const raw of input) {
    const r = { ...raw, service: raw.service.trim().toLowerCase() };
    if (
      !r.service ||
      !r.region ||
      !/^\d{4}-\d{2}-\d{2}$/.test(r.date) ||
      new Date(r.date).toISOString().slice(0, 10) !== r.date
    )
      throw Error("Invalid service key or date");
    if (r.service !== raw.service)
      issue(r, "Normalized service name from " + raw.service);
    if (r.date < dates.at(-1)) issue(r, "Out of order. Sorted by date.");
    dates.push(r.date);
    services.add(r.service);
    const key = r.date + "|" + r.service;
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    const same = (a) =>
      ["region", "requests", "errors", "cost_usd", "p95_ms"].every(
        (k) => a[k] === r[k],
      );
    if (group.some(same)) issue(r, "Exact duplicate removed.");
    else group.push(r);
  }
  if (!dates.length) throw Error("No dates found");
  dates.sort();
  const days = calendar(dates[0], dates.at(-1));
  const rows = [];
  // The feed promises one observation per service per day.
  for (const date of days)
    for (const service of services) {
      const group = groups.get(date + "|" + service);
      if (!group) {
        issue({ date, service }, "Missing day. Left as a gap.");
        continue;
      }
      if (group.length > 1) {
        issue(
          { date, service },
          "Conflicting records (" +
            group.map((r) => r.requests).join(" vs ") +
            " requests). All excluded.",
        );
        continue;
      }
      const [r] = group;
      if (
        ![r.requests, r.errors].every(Number.isSafeInteger) ||
        r.errors < 0 ||
        r.errors > r.requests
      ) {
        issue(r, "Invalid counts. Record excluded.");
        continue;
      }
      if (!Number.isFinite(r.p95_ms) || r.p95_ms < 0) {
        issue(r, "Missing or invalid P95. Other metrics retained.");
        r.p95_ms = null;
      }
      if (!Number.isFinite(r.cost_usd) || r.cost_usd < 0) {
        issue(
          r,
          "Unverified cost (" + r.cost_usd + " USD). Excluded from spend only.",
        );
        r.cost_usd = null;
      }
      rows.push(r);
    }
  return {
    rows,
    days,
    services: [...services].sort(),
    issues: issues.sort((a, b) => a.date.localeCompare(b.date)),
  };
}

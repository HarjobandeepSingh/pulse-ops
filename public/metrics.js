// Work in UTC calendar days so filters do not shift across time zones.
export function shift(date, days) {
  return new Date(Date.parse(date) + days * 86400000)
    .toISOString()
    .slice(0, 10);
}

export function calendar(start, end) {
  const days = [];
  for (let date = start; date <= end; date = shift(date, 1)) days.push(date);
  return days;
}

export function summarize(rows) {
  if (!rows.length)
    return {
      requests: null,
      errors: null,
      rate: null,
      cost: null,
      latency: null,
    };
  const total = (key) => rows.reduce((sum, row) => sum + row[key], 0);
  const requests = total("requests");
  const errors = total("errors");
  const p = rows
    .map((r) => r.p95_ms)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const mid = Math.floor(p.length / 2);
  const costs = rows.filter((r) => r.cost_usd !== null);
  return {
    requests,
    errors,
    rate: requests ? (errors / requests) * 100 : null,
    latency: !p.length
      ? null
      : p.length % 2
        ? p[mid]
        : (p[mid - 1] + p[mid]) / 2,
    cost: costs.length
      ? costs.reduce((sum, r) => sum + Math.round(100 * r.cost_usd), 0) / 100
      : null,
  };
}

// Compare complete, equal windows only. Rates are expressed as percentages.
export function compare(rows, start, end) {
  const days = calendar(start, end);
  const previousStart = shift(start, -days.length);
  const current = rows.filter((r) => r.date >= start && r.date <= end);
  const previous = rows.filter(
    (r) => r.date >= previousStart && r.date < start,
  );
  const now = summarize(current);
  const before = summarize(previous);
  const complete =
    current.length === days.length && previous.length === days.length;
  const change =
    complete && now.rate !== null && before.rate !== null
      ? now.rate - before.rate
      : null;
  return {
    now,
    before,
    current,
    change,
    alert: change !== null && change >= 0.5 && now.rate >= before.rate * 1.5,
  };
}

// Rows are sorted and unique per service-day after cleaning.
export function elevatedRun(rows, end) {
  const history = rows.filter((r) => r.date <= end);
  if (history.at(-1)?.date !== end) return null;
  const rates = history.map((r) => (r.requests ? r.errors / r.requests : null));
  // Try the longest run first, reserving a week of observations as a baseline.
  for (let i = 7; i < history.length; i++) {
    const baseline = rates.slice(0, i).filter(Number.isFinite);
    if (baseline.length < 7) continue;
    const peak = Math.max(...baseline);
    const run = history.slice(i);
    if (
      run.every(
        (r, j) =>
          r.date === shift(end, j + 1 - run.length) && rates[i + j] > peak,
      )
    ) {
      return { start: run[0].date, days: run.length };
    }
  }
  return null;
}

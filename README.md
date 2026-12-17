# Pulse

A morning dashboard for an operations lead. Start with **Search**. From Oct 17 to 23 versus Oct 24 to 30, its error rate rose from 0.84% to 2.70% and its median daily p95 latency rose from 264 ms to 1,102 ms. Check recent Search releases and upstream latency first. The data alone cannot establish a cause.

## Run

With Node.js 20 or newer, run `node server.js` in this folder and open http://localhost:3000. No install, keys or database required. Run `node --test` for the tests.

## Review in a minute

1. The latest seven days show 10,454,127 requests, 62,655 errors and $3,974.71 in spend. Select a metric to change the chart.
2. Click **View investigation** to isolate its 42,156 errors. Change the period to 30 days and select Spend to see the missing cost.
3. Select web-gateway for Oct 19 alone. Missing data shows as unavailable. Open Data quality to inspect the source issues. The search box narrows the table only.

## How it works

The server reads the original JSON on startup. `clean.js` normalizes the rows and records issues. GET /api/usage serves the result. With only 241 input rows, the browser can filter and aggregate locally using the same functions tested in `public/metrics.js`.

- Assume one row per service per UTC day. Normalize service names, sort and collapse exact duplicates. On Oct 19 two payments-api rows disagree after normalization. Exclude both and leave the missing web-gateway day empty. There are 238 usable service-days out of 240.
- Keep requests and errors when latency or cost is unavailable. Exclude null latency and the negative Search cost from their respective metrics. The latter might be a credit, so the spend figure needs confirmation. Sum costs in cents.
- Divide total errors by total requests. The median of available daily p95 values describes a typical day. A true period p95 would require the underlying distribution.
- Compare each service with the immediately preceding window of equal length only when both are complete. Flag a rise of at least 0.5 percentage points and at least 1.5 times the previous rate. These are triage heuristics. The chart leaves incomplete days blank.

## Next improvement

Ask the data producer for stable service IDs and a revision timestamp so conflicting records can be resolved without guessing which service they belong to.

## Reading the warning

For an already flagged service, look back through the full history up to the selected end date. Find the longest uninterrupted run ending on that date where every daily error rate exceeds the highest rate before the run, with at least seven valid earlier days. Show the start only for a run of two or more days. This describes the visible change, not when the underlying failure actually began.

Impact uses the selected dates across all services, even after drilling into one service. Hide the shares if any service-day is missing. The investigation button keeps the same dates so the numbers stay comparable.

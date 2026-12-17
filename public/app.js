import { calendar, shift, compare, summarize, elevatedRun } from "./metrics.js";
const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString("en-US");
const date = (d) =>
  new Date(d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const labels = { requests: "Requests", rate: "Error rate", cost: "Spend" };
const ink = "#111513";
function value(k, n) {
  if (n == null) return "N/A";
  if (k === "rate") return n.toFixed(2) + "%";
  if (k === "cost")
    return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
  if (k === "latency") return fmt(n) + " ms";
  if (k === "change") return (n > 0 ? "+" : "") + n.toFixed(2) + " pp";
  return fmt(n);
}

let data, start, end, tableRows;
let metric = "rate",
  sort = "rate",
  direction = -1;
const columns = {
  name: "Service",
  requests: "Requests",
  errors: "Errors",
  rate: "Error rate",
  change: "Δ rate",
  latency: "Median P95",
  cost: "Spend",
};

function table() {
  const query = $("query").value.trim().toLowerCase();
  const visible = tableRows.filter((r) =>
    (r.name + " " + r.region).toLowerCase().includes(query),
  );
  visible.sort((a, b) => {
    if (a[sort] == null || b[sort] == null)
      return Number(a[sort] == null) - Number(b[sort] == null);
    return (
      direction *
      (sort === "name" ? a.name.localeCompare(b.name) : a[sort] - b[sort])
    );
  });
  $("columns").innerHTML = Object.entries(columns)
    .map(
      ([key, name]) =>
        '<th aria-sort="' +
        (key === sort ? (direction > 0 ? "ascending" : "descending") : "none") +
        '"><button data-key="' +
        key +
        '">' +
        name +
        (key === sort ? (direction > 0 ? " ↑" : " ↓") : "") +
        "</button></th>",
    )
    .join("");
  $("rows").innerHTML =
    visible
      .map(
        (r) =>
          '<tr><td><button data-service="' +
          esc(r.name) +
          '">' +
          esc(r.name) +
          "</button>" +
          (r.alert ? " <em>Investigate</em>" : "") +
          "<small>" +
          esc(r.region) +
          (r.partial ? " · Partial" : "") +
          "</small></td>" +
          Object.keys(columns)
            .slice(1)
            .map(
              (k) =>
                '<td class="' +
                (r.alert && ["rate", "change"].includes(k) ? "bad" : "") +
                '">' +
                value(k, r[k]) +
                "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("") ||
    '<tr><td colspan="7">No matching services. Clear the search to see all.</td></tr>';
}
function selectService(name) {
  $("service").value = name;
  $("query").value = "";
  render();
}
function render() {
  const chosen = $("service").value;
  const names = chosen ? [chosen] : data.services;
  const days = calendar(start, end);
  const prior = days.map((d) => shift(d, -days.length));
  const selected = data.rows.filter((r) => names.includes(r.service));
  const current = selected.filter((r) => r.date >= start && r.date <= end);
  const summary = summarize(current);
  tableRows = names.map((name) => {
    const rows = selected.filter((r) => r.service === name);
    const c = compare(rows, start, end);
    return {
      name,
      region: rows[0]?.region || "",
      ...c.now,
      ...c,
      partial:
        c.current.length !== days.length ||
        c.current.some((r) => r.p95_ms === null || r.cost_usd === null),
    };
  });
  $("period").textContent = date(start) + " – " + date(end) + " ▾";
  const worst = tableRows
    .filter((r) => r.alert)
    .sort((a, b) => b.change - a.change)[0];
  const unpaired = tableRows.filter((r) => r.change === null).length;
  const insight = $("insight");
  insight.className = worst ? "warning" : "";
  const explanation =
    "Flags a rise of at least 0.5 percentage points and 50% relative to the previous equal period. Requires complete days.";
  if (worst) {
    const run = elevatedRun(
      data.rows.filter((r) => r.service === worst.name),
      end,
    );
    const overall = data.rows.filter((r) => r.date >= start && r.date <= end);
    const totals = summarize(overall);
    const share = (key) => ((100 * worst[key]) / totals[key]).toFixed(1) + "%";
    const onset =
      run && run.days > 1
        ? "Daily error rate above its earlier peak for " +
          run.days +
          " days, starting " +
          date(run.start) +
          ". "
        : "";
    const impact =
      overall.length === days.length * data.services.length && totals.errors > 0
        ? share("errors") +
          " of all errors on " +
          share("requests") +
          " of traffic this period."
        : "";
    const latency = [
      ...worst.current,
      ...selected.filter(
        (r) => r.service === worst.name && prior.includes(r.date),
      ),
    ].every((r) => r.p95_ms !== null);
    insight.innerHTML =
      '<strong aria-hidden="true">ϟ</strong><div><b>Investigate ' +
      esc(worst.name) +
      "</b><p>Error rate rose from " +
      value("rate", worst.before.rate) +
      " to " +
      value("rate", worst.rate) +
      " vs. prior " +
      days.length +
      " days." +
      (latency
        ? " Daily P95 median: " +
          value("latency", worst.before.latency) +
          " to " +
          value("latency", worst.latency) +
          "."
        : "") +
      "</p>" +
      (onset || impact ? "<p>" + onset + impact + "</p>" : "") +
      "</div>";
    if (!chosen) {
      const button = document.createElement("button");
      button.textContent = "View investigation →";
      button.onclick = () => selectService(worst.name);
      insight.append(button);
    }
  } else {
    insight.textContent =
      unpaired === names.length
        ? "Insufficient coverage to compare these dates."
        : "No sharp error rate increases among comparable services.";
  }
  insight.title = explanation;
  const daily = (d) => {
    const rows = selected.filter((r) => r.date === d);
    if (rows.length !== names.length) return null;
    const stats = summarize(rows);
    if (rows.some((r) => r.cost_usd === null)) stats.cost = null;
    return stats;
  };
  const series = days.map(daily),
    baseline = prior.map(daily);
  const costCount = current.filter((r) => r.cost_usd !== null).length;
  const expected = days.length * names.length;
  const notes = {
    requests: current.length + " of " + expected + " service-days",
    rate: value("errors", summary.errors) + " errors",
    cost:
      costCount === expected
        ? "All costs reported"
        : costCount + " of " + expected + " costs included",
  };
  $("cards").innerHTML = Object.entries(labels)
    .map(
      ([k, label]) =>
        '<button aria-pressed="' +
        (metric === k) +
        '" data-key="' +
        k +
        '"><span>' +
        label +
        "</span><b>" +
        value(k, summary[k]) +
        "</b><small>" +
        notes[k] +
        "</small>" +
        spark(
          series.map((r) => r?.[k]),
          ink,
        ) +
        "</button>",
    )
    .join("");
  $("metric").textContent = labels[metric] + " by day";
  $("coverage").textContent =
    (current.length < expected ? "Partial totals. " : "") +
    (unpaired
      ? unpaired + " of " + names.length + " services lack a full comparison. "
      : "") +
    "Gaps indicate incomplete days.";
  graph(
    days,
    prior,
    series.map((r) => r?.[metric]),
    baseline.map((r) => r?.[metric]),
  );
  table();
}

function path(values, x, y) {
  return values
    .map((v, i) =>
      v == null ? "" : (values[i - 1] == null ? "M" : "L") + x(i) + " " + y(v),
    )
    .join(" ");
}
function spark(values, color) {
  const valid = values.filter(Number.isFinite);
  if (valid.length < 2) return "";
  const low = Math.min(...valid),
    range = Math.max(...valid) - low || 1;
  const d = path(
    values,
    (i) => 2 + (i * 96) / (values.length - 1),
    (v) => 32 - ((v - low) * 28) / range,
  );
  return (
    '<svg aria-hidden="true" viewBox="0 0 100 36"><path d="' +
    d +
    '" fill="none" stroke="' +
    color +
    '" stroke-width="1.6" stroke-linejoin="round"/></svg>'
  );
}

function graph(days, prior, now, old) {
  const box = $("chart"),
    width = box.clientWidth || 900;
  const step = (width - 94) / Math.max(1, days.length - 1);
  const x = (i) => (days.length === 1 ? width / 2 : 68 + i * step);
  const max = Math.max(...[...now, ...old].filter(Number.isFinite), 0);
  const ceiling =
    Math.ceil(max * 1.08 * (metric === "rate" ? 10 : 1)) /
      (metric === "rate" ? 10 : 1) || 1;
  const y = (v) => 162 - (145 * v) / ceiling;
  const hasPrior = old.some(Number.isFinite);
  $("prior").hidden = !hasPrior;
  let svg = '<svg aria-hidden="true" width="100%" height="200">';
  for (let i = 0; i <= 4; i++) {
    const v = (i * ceiling) / 4;
    const tick =
      metric === "rate"
        ? v.toFixed(2) + "%"
        : (metric === "cost" ? "$" : "") +
          v.toLocaleString("en-US", {
            notation: "compact",
            maximumFractionDigits: 1,
          });
    svg +=
      '<path d="M60 ' +
      y(v) +
      "H" +
      (width - 12) +
      '" stroke="#ecefee"/><text x="49" y="' +
      (y(v) + 4) +
      '" text-anchor="end">' +
      tick +
      "</text>";
  }
  const interval = Math.ceil(65 / step);
  days.forEach((d, i) => {
    if (
      i === days.length - 1 ||
      (i % interval === 0 && (days.length - 1 - i) * step >= 60)
    )
      svg +=
        '<text x="' +
        x(i) +
        '" y="188" text-anchor="middle">' +
        date(d) +
        "</text>";
  });
  for (const series of [old, now]) {
    const color = series === old ? "#969c98" : ink;
    svg +=
      '<path d="' +
      path(series, x, y) +
      '" fill="none" stroke="' +
      color +
      '" stroke-width="' +
      (series === old ? 2 : 3) +
      '" stroke-linejoin="round" ' +
      (series === old ? 'stroke-dasharray="5 5"' : "") +
      "/>";
    series.forEach((v, i) => {
      if (v != null)
        svg +=
          '<circle cx="' +
          x(i) +
          '" cy="' +
          y(v) +
          '" r="' +
          (days.length > 14 ? 2 : series === old ? 3 : 4) +
          '" stroke="white" fill="' +
          (series === now ? "#21ae5f" : color) +
          '"/>';
    });
  }
  box.style.setProperty("--line", ink);
  $("metric").parentElement.style.setProperty("--line", ink);
  box.innerHTML = svg + "</svg><output hidden></output>";
  const tip = box.querySelector("output");
  days.forEach((d, i) => {
    const hit = document.createElement("button");
    const text =
      date(d) +
      " · " +
      value(metric, now[i]) +
      "\n" +
      date(prior[i]) +
      " · " +
      value(metric, old[i]);
    hit.setAttribute("aria-label", text);
    const w = days.length === 1 ? 50 : Math.min(step, 52);
    hit.style.cssText = "left:" + (x(i) - w / 2) + "px;width:" + w + "px";
    hit.onfocus =
      hit.onmouseenter =
      hit.onclick =
        () => {
          tip.hidden = false;
          tip.textContent = text;
          tip.style.left = Math.max(0, Math.min(width - 160, x(i) - 75)) + "px";
        };
    hit.onblur = hit.onmouseleave = () => (tip.hidden = true);
    box.append(hit);
  });
}
function init() {
  end = data.days.at(-1);
  start = data.days.at(-7) || data.days[0];
  $("service").add(new Option("All services", ""));
  data.services.forEach((s) => $("service").add(new Option(s, s)));
  $("asof").textContent =
    "Through " +
    date(end) +
    ", " +
    end.slice(0, 4) +
    " · " +
    data.services.length +
    " services";
  $("quality").textContent = "Data quality · " + data.issues.length;
  $("scope").textContent =
    "Full dataset · " +
    data.rows.length +
    " of " +
    data.days.length * data.services.length +
    " service-days usable. Negative costs may be credits and need confirmation.";
  $("issues").innerHTML = data.issues
    .map(
      (i) =>
        "<article><b>" +
        date(i.date) +
        " · " +
        esc(i.service) +
        "</b><p>" +
        esc(i.note) +
        "</p></article>",
    )
    .join("");
  $("quality").onclick = () => $("audit").showModal();
  $("close").onclick = () => $("audit").close();
  $("service").onchange = () => selectService($("service").value);
  $("query").oninput = table;
  $("columns").onclick = (e) => {
    const key = e.target.dataset.key;
    if (!key) return;
    direction = sort === key ? -direction : key === "name" ? 1 : -1;
    sort = key;
    table();
  };
  $("rows").onclick = (e) => {
    if (e.target.dataset.service) selectService(e.target.dataset.service);
  };
  $("cards").onclick = (e) => {
    const key = e.target.closest("button")?.dataset.key;
    if (key) {
      metric = key;
      render();
      $("cards")
        .querySelector("[aria-pressed=true]")
        .focus({ preventScroll: true });
    }
  };
  for (const id of ["start", "end"]) {
    $(id).min = data.days[0];
    $(id).max = end;
  }
  $("period").onclick = () => {
    $("start").value = start;
    $("end").value = end;
    $("range").showModal();
  };
  $("cancel").onclick = () => $("range").close();
  $("presets").onclick = (e) => {
    if (e.target.value) {
      $("start").value = data.days.at(-Number(e.target.value)) || data.days[0];
      $("end").value = data.days.at(-1);
      $("dates").requestSubmit();
    }
  };
  $("dates").onsubmit = (e) => {
    e.preventDefault();
    if ($("start").value > $("end").value) {
      alert("Choose a start date on or before the end date.");
      return;
    }
    start = $("start").value;
    end = $("end").value;
    $("range").close();
    render();
  };
  $("load").hidden = true;
  $("app").hidden = false;
  render();
  window.addEventListener("resize", () => render());
}
async function boot() {
  try {
    const response = await fetch("/api/usage");
    if (!response.ok) throw Error("API unavailable");
    data = await response.json();
    init();
  } catch (error) {
    console.error(error);
    $("app").hidden = true;
    $("load").hidden = false;
    $("load").innerHTML = "Unable to load service data. <button>Retry</button>";
    $("load").querySelector("button").onclick = () => location.reload();
  }
}
boot();

<script>
  import {
    Chart,
    LineController,
    LineElement,
    PointElement,
    LinearScale,
    CategoryScale,
    Tooltip,
    Legend,
    Filler,
  } from 'chart.js';
  import { listCanonicalTests, getTimeSeries } from '../lib/db.js';

  Chart.register(
    LineController,
    LineElement,
    PointElement,
    LinearScale,
    CategoryScale,
    Tooltip,
    Legend,
    Filler,
  );

  let metrics = $state([]);
  let selected = $state(null);
  let series = $state([]);
  let loadingMetrics = $state(true);
  let loadingSeries = $state(false);
  let error = $state(null);

  let canvasEl = $state(null);
  let chart = null;

  // CSS var resolver (with fallback)
  function cssVar(name, fallback) {
    if (typeof window === 'undefined') return fallback;
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  async function loadMetrics() {
    loadingMetrics = true;
    error = null;
    try {
      metrics = await listCanonicalTests();
    } catch (e) {
      error = e?.message || String(e);
      metrics = [];
    } finally {
      loadingMetrics = false;
    }
  }

  async function selectMetric(m) {
    selected = m;
    loadingSeries = true;
    try {
      const data = await getTimeSeries(m.canonical);
      // sort ascending by date
      series = [...data].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    } catch (e) {
      error = e?.message || String(e);
      series = [];
    } finally {
      loadingSeries = false;
    }
  }

  $effect(() => {
    loadMetrics();
  });

  // Render / update chart when series or canvas changes
  $effect(() => {
    if (!canvasEl) return;
    if (!series || series.length === 0) {
      if (chart) {
        chart.destroy();
        chart = null;
      }
      return;
    }

    // Always destroy and rebuild for simplicity / leak safety on metric change
    if (chart) {
      chart.destroy();
      chart = null;
    }

    const labels = series.map((p) => p.date);
    const values = series.map((p) => Number(p.value));
    const unit = series[0]?.unit ?? '';

    const text = cssVar('--text', '#e6e8ec');
    const textDim = cssVar('--text-dim', '#8b95a3');
    const border = cssVar('--border', '#2d3742');
    const accent = cssVar('--accent', '#ff6b35');
    const warn = cssVar('--warn', '#ffd166');

    // Reference range: only render band if all points share the same refLow / refHigh
    const refLows = series.map((p) => (p.refLow == null ? null : Number(p.refLow)));
    const refHighs = series.map((p) => (p.refHigh == null ? null : Number(p.refHigh)));
    const allLow = refLows[0];
    const allHigh = refHighs[0];
    const sameLow = allLow != null && refLows.every((v) => v === allLow);
    const sameHigh = allHigh != null && refHighs.every((v) => v === allHigh);

    const datasets = [
      {
        label: `${selected?.displayName ?? 'Value'}${unit ? ' (' + unit + ')' : ''}`,
        data: values,
        borderColor: text,
        backgroundColor: accent,
        pointBackgroundColor: accent,
        pointBorderColor: text,
        pointRadius: 4,
        pointHoverRadius: 6,
        borderWidth: 2,
        tension: 0.25,
        fill: false,
        order: 1,
      },
    ];

    // Reference range as two dashed lines + filled band (using fill: between datasets)
    if (sameLow && sameHigh) {
      // Push high first, then low with fill: '-1' so chart.js fills between them
      datasets.push({
        label: `Ref high (${allHigh})`,
        data: labels.map(() => allHigh),
        borderColor: warn,
        borderWidth: 1,
        borderDash: [6, 4],
        pointRadius: 0,
        fill: false,
        tension: 0,
        order: 2,
      });
      datasets.push({
        label: `Ref low (${allLow})`,
        data: labels.map(() => allLow),
        borderColor: warn,
        borderWidth: 1,
        borderDash: [6, 4],
        pointRadius: 0,
        fill: '-1',
        backgroundColor: 'rgba(255, 209, 102, 0.08)',
        tension: 0,
        order: 2,
      });
    } else if (sameLow) {
      datasets.push({
        label: `Ref low (${allLow})`,
        data: labels.map(() => allLow),
        borderColor: warn,
        borderWidth: 1,
        borderDash: [6, 4],
        pointRadius: 0,
        fill: false,
        tension: 0,
        order: 2,
      });
    } else if (sameHigh) {
      datasets.push({
        label: `Ref high (${allHigh})`,
        data: labels.map(() => allHigh),
        borderColor: warn,
        borderWidth: 1,
        borderDash: [6, 4],
        pointRadius: 0,
        fill: false,
        tension: 0,
        order: 2,
      });
    }

    chart = new Chart(canvasEl, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            display: true,
            labels: { color: textDim, boxWidth: 12, font: { size: 11 } },
          },
          tooltip: {
            backgroundColor: '#1a2027',
            titleColor: text,
            bodyColor: text,
            borderColor: border,
            borderWidth: 1,
          },
        },
        scales: {
          x: {
            ticks: { color: textDim, font: { size: 11 } },
            grid: { color: border, drawBorder: false },
          },
          y: {
            ticks: { color: textDim, font: { size: 11 } },
            grid: { color: border, drawBorder: false },
            title: unit ? { display: true, text: unit, color: textDim } : undefined,
          },
        },
      },
    });

    return () => {
      if (chart) {
        chart.destroy();
        chart = null;
      }
    };
  });
</script>

<section class="trends">
  {#if loadingMetrics}
    <div class="empty full">Loading metrics…</div>
  {:else if error && metrics.length === 0}
    <div class="empty full error">Error: {error}</div>
  {:else if metrics.length === 0}
    <div class="empty full">No data yet. Upload reports first.</div>
  {:else}
    <aside class="sidebar">
      <div class="sidebar-head">Metrics</div>
      <ul>
        {#each metrics as m (m.canonical)}
          <li>
            <button
              class="metric-btn"
              class:active={selected?.canonical === m.canonical}
              onclick={() => selectMetric(m)}
            >
              <span class="m-name">{m.displayName}</span>
              <span class="badge">{m.count}</span>
            </button>
          </li>
        {/each}
      </ul>
    </aside>

    <div class="pane">
      {#if !selected}
        <div class="empty">Select a metric on the left to view its trend.</div>
      {:else if loadingSeries}
        <div class="empty">Loading data…</div>
      {:else if series.length === 0}
        <div class="empty">No data points for {selected.displayName}.</div>
      {:else}
        <div class="chart-head">
          <h2>{selected.displayName}</h2>
          <div class="head-sub">
            {series.length} point{series.length === 1 ? '' : 's'}
            {#if series[0]?.unit}· {series[0].unit}{/if}
          </div>
        </div>
        <div class="chart-wrap">
          <canvas bind:this={canvasEl}></canvas>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Value</th>
                <th>Unit</th>
                <th>Lab</th>
              </tr>
            </thead>
            <tbody>
              {#each series as p}
                <tr>
                  <td>{p.date}</td>
                  <td class="val">{p.value}</td>
                  <td class="dim">{p.unit ?? ''}</td>
                  <td class="dim">{p.lab ?? ''}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .trends {
    display: grid;
    grid-template-columns: 240px 1fr;
    gap: 16px;
    min-height: 500px;
  }

  .empty {
    padding: 32px;
    text-align: center;
    color: var(--text-dim);
    background: var(--panel);
    border: 1px dashed var(--border);
    border-radius: 8px;
  }
  .empty.full { grid-column: 1 / -1; }
  .empty.error { color: var(--danger); border-color: var(--danger); }

  .sidebar {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px;
    align-self: start;
    max-height: 70vh;
    overflow-y: auto;
  }
  .sidebar-head {
    padding: 8px 10px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-dim);
  }
  .sidebar ul { list-style: none; margin: 0; padding: 0; }
  .sidebar li { margin: 2px 0; }

  .metric-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: transparent;
    color: var(--text);
    border: 1px solid transparent;
    border-radius: 6px;
    padding: 8px 10px;
    font-size: 13px;
    font-weight: 400;
    text-align: left;
    cursor: pointer;
  }
  .metric-btn:hover { background: var(--panel-2); }
  .metric-btn.active {
    background: var(--panel-2);
    border-color: var(--border);
    color: var(--text);
    font-weight: 500;
  }
  .m-name {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    flex: 1;
  }
  .badge {
    background: var(--bg);
    color: var(--text-dim);
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 1px 8px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }

  .pane {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .chart-head { display: flex; justify-content: space-between; align-items: baseline; }
  .chart-head h2 { margin: 0; font-size: 16px; font-weight: 600; }
  .head-sub { font-size: 12px; color: var(--text-dim); }

  .chart-wrap {
    position: relative;
    height: 340px;
    width: 100%;
  }

  .table-wrap { overflow-x: auto; }
  .val { font-variant-numeric: tabular-nums; font-weight: 500; }
  .dim { color: var(--text-dim); }

  @media (max-width: 720px) {
    .trends {
      grid-template-columns: 1fr;
    }
    .sidebar { max-height: 240px; }
  }
</style>

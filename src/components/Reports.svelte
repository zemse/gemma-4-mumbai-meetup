<script>
  import { listReports, deleteReport } from '../lib/db.js';

  let reports = $state([]);
  let expanded = $state(new Set());
  let loading = $state(true);
  let error = $state(null);

  async function refresh() {
    loading = true;
    error = null;
    try {
      reports = await listReports();
    } catch (e) {
      error = e?.message || String(e);
      reports = [];
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    refresh();
  });

  function toggle(id) {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    expanded = next;
  }

  async function handleDelete(id, date, lab) {
    const label = `${date}${lab ? ' — ' + lab : ''}`;
    if (!confirm(`Delete report ${label}? This cannot be undone.`)) return;
    try {
      await deleteReport(id);
      const next = new Set(expanded);
      next.delete(id);
      expanded = next;
      await refresh();
    } catch (e) {
      alert('Failed to delete report: ' + (e?.message || e));
    }
  }

  function formatRefRange(t) {
    const low = t.refLow ?? null;
    const high = t.refHigh ?? null;
    if (low == null && high == null) return '—';
    if (low != null && high != null) return `${low} – ${high}`;
    if (low != null) return `≥ ${low}`;
    return `≤ ${high}`;
  }

  function inRange(t) {
    if (t.value == null || isNaN(Number(t.value))) return null;
    const v = Number(t.value);
    if (t.refLow != null && v < Number(t.refLow)) return 'low';
    if (t.refHigh != null && v > Number(t.refHigh)) return 'high';
    if (t.refLow != null || t.refHigh != null) return 'ok';
    return null;
  }
</script>

<section class="reports">
  {#if loading}
    <div class="empty">Loading reports…</div>
  {:else if error}
    <div class="empty error">Error loading reports: {error}</div>
  {:else if reports.length === 0}
    <div class="empty">No reports yet. Upload one to get started.</div>
  {:else}
    <ul class="report-list">
      {#each reports as r (r.id)}
        <li class="card">
          <div class="card-head">
            <div class="meta">
              <div class="date">{r.date ?? 'Unknown date'}</div>
              <div class="sub">
                {#if r.lab}<span class="lab">{r.lab}</span>{/if}
                {#if r.source}<span class="source" title={r.source}>{r.source}</span>{/if}
                <span class="count">{r.tests?.length ?? 0} test{(r.tests?.length ?? 0) === 1 ? '' : 's'}</span>
              </div>
            </div>
            <div class="actions">
              <button class="secondary" onclick={() => toggle(r.id)}>
                {expanded.has(r.id) ? 'Hide' : 'View'}
              </button>
              <button class="danger" onclick={() => handleDelete(r.id, r.date, r.lab)}>Delete</button>
            </div>
          </div>

          {#if expanded.has(r.id)}
            <div class="tests">
              {#if !r.tests || r.tests.length === 0}
                <div class="empty small">No tests in this report.</div>
              {:else}
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Value</th>
                      <th>Unit</th>
                      <th>Reference</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each r.tests as t}
                      {@const flag = inRange(t)}
                      <tr>
                        <td>
                          <div class="t-name">{t.name}</div>
                          {#if t.canonical && t.canonical !== t.name}
                            <div class="t-canon">{t.canonical}</div>
                          {/if}
                        </td>
                        <td>
                          <span class="value" class:low={flag === 'low'} class:high={flag === 'high'} class:ok={flag === 'ok'}>
                            {t.value ?? '—'}
                          </span>
                        </td>
                        <td class="dim">{t.unit ?? ''}</td>
                        <td class="dim">{formatRefRange(t)}</td>
                        <td class="dim">{t.note ?? ''}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .reports { display: block; }

  .empty {
    padding: 32px;
    text-align: center;
    color: var(--text-dim);
    background: var(--panel);
    border: 1px dashed var(--border);
    border-radius: 8px;
  }
  .empty.small { padding: 16px; }
  .empty.error { color: var(--danger); border-color: var(--danger); }

  .report-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .card {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
  }

  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 16px;
  }

  .meta { min-width: 0; flex: 1; }
  .date { font-weight: 600; font-size: 15px; }
  .sub {
    margin-top: 4px;
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 12px;
    color: var(--text-dim);
  }
  .lab { color: var(--accent-2); }
  .source {
    max-width: 260px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .count {
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 1px 8px;
  }

  .actions { display: flex; gap: 8px; flex-shrink: 0; }

  .tests {
    border-top: 1px solid var(--border);
    background: var(--panel-2);
    padding: 8px 16px 16px;
    overflow-x: auto;
  }

  .t-name { font-weight: 500; }
  .t-canon { font-size: 11px; color: var(--text-dim); }
  .dim { color: var(--text-dim); }

  .value { font-variant-numeric: tabular-nums; font-weight: 500; }
  .value.low { color: var(--warn); }
  .value.high { color: var(--danger); }
  .value.ok { color: var(--ok); }

  @media (max-width: 640px) {
    .card-head { flex-direction: column; align-items: stretch; }
    .actions { justify-content: flex-end; }
  }
</style>

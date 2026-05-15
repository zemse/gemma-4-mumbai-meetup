<script>
  import { saveReport } from '../lib/db.js';

  let { extracted, source = '', oncomplete } = $props();

  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function cloneTests(arr) {
    return (arr || []).map((t) => ({
      name: t.name ?? '',
      value: t.value ?? '',
      unit: t.unit ?? '',
      refLow: t.refLow ?? '',
      refHigh: t.refHigh ?? '',
      note: t.note ?? ''
    }));
  }

  let tests = $state(cloneTests(extracted?.tests));
  let date = $state(extracted?.reportDate || todayISO());
  let lab = $state(extracted?.lab || '');
  let saving = $state(false);
  let saveErr = $state('');

  function addRow() {
    tests = [...tests, { name: '', value: '', unit: '', refLow: '', refHigh: '', note: '' }];
  }

  function deleteRow(i) {
    tests = tests.filter((_, idx) => idx !== i);
  }

  async function save() {
    saving = true;
    saveErr = '';
    try {
      await saveReport({ date, lab, source, tests });
      saving = false;
      oncomplete?.();
    } catch (e) {
      saveErr = e.message || String(e);
      saving = false;
    }
  }
</script>

<section class="review">
  <h2>Review extracted tests</h2>

  <div class="head">
    <label class="lbl">
      <span>Report date</span>
      <input type="date" bind:value={date} />
    </label>
    <label class="lbl">
      <span>Lab</span>
      <input type="text" bind:value={lab} placeholder="Lab / clinic name" />
    </label>
    <label class="lbl src">
      <span>Source</span>
      <input type="text" value={source} readonly />
    </label>
  </div>

  <div class="tablewrap">
    <table>
      <thead>
        <tr>
          <th>Name</th>
          <th>Value</th>
          <th>Unit</th>
          <th>Ref Low</th>
          <th>Ref High</th>
          <th>Note</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {#each tests as t, i (i)}
          <tr>
            <td><input type="text" bind:value={t.name} /></td>
            <td><input type="text" bind:value={t.value} /></td>
            <td><input type="text" bind:value={t.unit} /></td>
            <td><input type="text" bind:value={t.refLow} /></td>
            <td><input type="text" bind:value={t.refHigh} /></td>
            <td><input type="text" bind:value={t.note} /></td>
            <td>
              <button class="danger small" onclick={() => deleteRow(i)} title="Delete row">x</button>
            </td>
          </tr>
        {/each}
        {#if !tests.length}
          <tr><td colspan="7" class="empty">No tests yet. Add a row to get started.</td></tr>
        {/if}
      </tbody>
    </table>
  </div>

  <div class="actions">
    <button class="secondary" onclick={addRow}>Add row</button>
    <button onclick={save} disabled={saving || !tests.length}>
      {saving ? 'Saving...' : 'Save report'}
    </button>
    {#if saveErr}
      <span class="err">{saveErr}</span>
    {/if}
  </div>

  <details class="raw">
    <summary>Raw model output (debug)</summary>
    <pre>{typeof extracted?.raw === 'string' ? extracted.raw : JSON.stringify(extracted?.raw, null, 2)}</pre>
  </details>
</section>

<style>
  .review {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
  .head {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 12px;
  }
  .lbl {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: var(--text-dim);
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .lbl input { width: 100%; }
  .src input { color: var(--text-dim); }
  .tablewrap {
    overflow-x: auto;
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  table { min-width: 720px; }
  td input {
    width: 100%;
    background: transparent;
    border: 1px solid transparent;
    padding: 4px 6px;
    border-radius: 4px;
  }
  td input:hover { border-color: var(--border); }
  td input:focus {
    background: var(--panel-2);
    border-color: var(--accent);
  }
  button.small {
    padding: 4px 10px;
    font-size: 12px;
  }
  .empty {
    text-align: center;
    color: var(--text-dim);
    font-style: italic;
    padding: 20px;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .err { color: var(--danger); font-size: 13px; }
  .raw {
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 8px 12px;
    font-size: 13px;
  }
  .raw summary {
    cursor: pointer;
    color: var(--text-dim);
    user-select: none;
  }
  .raw pre {
    margin: 10px 0 0;
    max-height: 280px;
    overflow: auto;
    font-size: 12px;
    color: var(--text-dim);
    white-space: pre-wrap;
    word-break: break-word;
  }
</style>

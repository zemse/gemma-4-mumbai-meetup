<script>
  import { fileToDataURLs } from '../lib/pdf.js';
  import Review from './Review.svelte';

  let { modelReady = false } = $props();

  let file = $state(null);
  let previews = $state([]);
  let models = $state([]);
  let selectedModel = $state('');
  let status = $state('idle');
  let errorMsg = $state('');
  let extracted = $state(null);
  let dragging = $state(false);
  let renderMsg = $state('');

  $effect(() => {
    (async () => {
      try {
        const res = await fetch('/api/models');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        models = data.models || [];
        selectedModel = data.default || (models[0]?.name ?? '');
      } catch (e) {
        errorMsg = `Failed to load models: ${e.message}`;
      }
    })();
  });

  async function handleFile(f) {
    if (!f) return;
    file = f;
    previews = [];
    extracted = null;
    errorMsg = '';
    status = 'rendering';
    renderMsg = f.type === 'application/pdf' ? 'Rendering PDF pages...' : 'Loading image...';
    try {
      const urls = await fileToDataURLs(f);
      previews = urls;
      status = 'idle';
      renderMsg = '';
    } catch (e) {
      errorMsg = e.message;
      status = 'error';
      renderMsg = '';
    }
  }

  function onDrop(e) {
    e.preventDefault();
    dragging = false;
    const f = e.dataTransfer?.files?.[0];
    if (f) handleFile(f);
  }

  function onDragOver(e) {
    e.preventDefault();
    dragging = true;
  }

  function onDragLeave(e) {
    e.preventDefault();
    dragging = false;
  }

  function onPick(e) {
    const f = e.target.files?.[0];
    if (f) handleFile(f);
  }

  async function extract() {
    if (!previews.length || !selectedModel) return;
    status = 'extracting';
    errorMsg = '';
    try {
      const res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imagesBase64: previews, model: selectedModel })
      });
      if (!res.ok) {
        const t = await res.text();
        throw new Error(`HTTP ${res.status}: ${t}`);
      }
      const data = await res.json();
      extracted = data;
      status = 'done';
    } catch (e) {
      errorMsg = `Extraction failed: ${e.message}`;
      status = 'error';
    }
  }

  function onComplete() {
    file = null;
    previews = [];
    extracted = null;
    status = 'idle';
  }

  let thumbs = $derived(previews.slice(0, 4));
  let extraCount = $derived(Math.max(0, previews.length - 4));
  let canExtract = $derived(
    modelReady && previews.length > 0 && selectedModel && status !== 'extracting' && status !== 'rendering'
  );
</script>

<section class="wrap">
  <div
    class="drop"
    class:dragging
    ondragover={onDragOver}
    ondragleave={onDragLeave}
    ondrop={onDrop}
    role="button"
    tabindex="0"
  >
    <input
      id="filepick"
      type="file"
      accept="application/pdf,image/*"
      onchange={onPick}
      hidden
    />
    <label for="filepick" class="dropinner">
      <div class="big">Drop a PDF or image here</div>
      <div class="dim">or click to choose a file</div>
      {#if file}
        <div class="filename">{file.name}</div>
      {/if}
    </label>
  </div>

  <div class="row">
    <label class="lbl">
      <span>Model</span>
      <select bind:value={selectedModel} disabled={!models.length}>
        {#each models as m}
          <option value={m.name}>{m.name}{m.size ? ` (${m.size})` : ''}</option>
        {/each}
      </select>
    </label>
    <button onclick={extract} disabled={!canExtract}>
      {#if status === 'extracting'}Extracting...{:else}Extract{/if}
    </button>
    {#if !modelReady}
      <span class="warn">Waiting for model server...</span>
    {/if}
  </div>

  {#if renderMsg}
    <div class="info">{renderMsg}</div>
  {/if}
  {#if status === 'extracting'}
    <div class="info">Extracting via {selectedModel}...</div>
  {/if}
  {#if errorMsg}
    <div class="err">{errorMsg}</div>
  {/if}

  {#if previews.length}
    <div class="thumbs">
      {#each thumbs as src, i}
        <div class="thumb">
          <img src={src} alt={`Page ${i + 1}`} />
          <span class="pnum">Page {i + 1}</span>
        </div>
      {/each}
      {#if extraCount > 0}
        <div class="thumb more">+{extraCount} more</div>
      {/if}
    </div>
    <div class="meta">{previews.length} page{previews.length === 1 ? '' : 's'}</div>
  {/if}

  {#if extracted}
    <Review extracted={extracted} source={file?.name ?? ''} oncomplete={onComplete} />
  {/if}
</section>

<style>
  .wrap {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .drop {
    border: 2px dashed var(--border);
    border-radius: 10px;
    background: var(--panel);
    transition: border-color 0.15s, background 0.15s;
  }
  .drop.dragging {
    border-color: var(--accent);
    background: var(--panel-2);
  }
  .dropinner {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 40px 16px;
    cursor: pointer;
    text-align: center;
  }
  .big { font-size: 16px; font-weight: 500; }
  .dim { font-size: 13px; color: var(--text-dim); }
  .filename {
    margin-top: 12px;
    font-size: 13px;
    color: var(--accent-2);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .row {
    display: flex;
    align-items: end;
    gap: 12px;
    flex-wrap: wrap;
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
  .lbl select { min-width: 220px; }
  .warn { color: var(--warn); font-size: 13px; }
  .info {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 10px 12px;
    font-size: 13px;
    color: var(--text-dim);
  }
  .err {
    background: var(--panel);
    border: 1px solid var(--danger);
    color: var(--danger);
    border-radius: 6px;
    padding: 10px 12px;
    font-size: 13px;
  }
  .thumbs {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 10px;
  }
  .thumb {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
    position: relative;
    aspect-ratio: 3 / 4;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    background: white;
  }
  .pnum {
    position: absolute;
    bottom: 6px;
    left: 6px;
    font-size: 11px;
    padding: 2px 6px;
    background: rgba(0, 0, 0, 0.6);
    color: white;
    border-radius: 4px;
  }
  .thumb.more {
    color: var(--text-dim);
    font-size: 14px;
  }
  .meta { font-size: 12px; color: var(--text-dim); }
</style>

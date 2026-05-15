<script>
  import Upload from './components/Upload.svelte';
  import Reports from './components/Reports.svelte';
  import Trends from './components/Trends.svelte';

  let tab = $state('upload');
  let serverStatus = $state({ state: 'loading', message: 'Connecting...' });

  $effect(() => {
    const es = new EventSource('/api/status');
    es.onmessage = (e) => { serverStatus = JSON.parse(e.data); };
    return () => es.close();
  });
</script>

<header>
  <h1>Blood Test Tracker</h1>
  <div class="status" class:ready={serverStatus.state === 'ready'} class:err={serverStatus.state === 'error'}>
    {serverStatus.message}
  </div>
</header>

<nav>
  <button class:active={tab === 'upload'} onclick={() => tab = 'upload'}>Upload</button>
  <button class:active={tab === 'reports'} onclick={() => tab = 'reports'}>Reports</button>
  <button class:active={tab === 'trends'} onclick={() => tab = 'trends'}>Trends</button>
</nav>

<main>
  {#if tab === 'upload'}
    <Upload modelReady={serverStatus.state === 'ready'} />
  {:else if tab === 'reports'}
    <Reports />
  {:else}
    <Trends />
  {/if}
</main>

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 24px;
    border-bottom: 1px solid var(--border);
    background: var(--panel);
  }
  h1 { margin: 0; font-size: 18px; font-weight: 600; }
  .status {
    font-size: 12px;
    color: var(--text-dim);
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--panel-2);
  }
  .status.ready { color: var(--ok); }
  .status.err { color: var(--danger); }
  nav {
    display: flex;
    gap: 4px;
    padding: 8px 24px;
    background: var(--panel);
    border-bottom: 1px solid var(--border);
  }
  nav button {
    background: transparent;
    color: var(--text-dim);
    padding: 6px 14px;
    border-radius: 6px;
  }
  nav button.active {
    background: var(--panel-2);
    color: var(--text);
  }
  main {
    padding: 24px;
    max-width: 1200px;
    margin: 0 auto;
  }
</style>

<script lang="ts">
  import { InspectorClient } from './core/client'
  import type { Inventory } from './core/types'
  import DropZone from './lib/DropZone.svelte'
  import FileReport from './lib/FileReport.svelte'

  interface Entry {
    key: number
    name: string
    status: 'inspecting' | 'done' | 'error'
    inventory?: Inventory
    error?: string
  }

  const client = new InspectorClient()
  let entries = $state<Entry[]>([])
  let nextKey = 0

  function addFiles(files: File[]) {
    // Newest batch goes on top, keeping the order the files were chosen in.
    const batch = files.map((file) => ({ file, key: nextKey++ }))
    entries.unshift(...batch.map(({ file, key }) => ({ key, name: file.name, status: 'inspecting' as const })))
    for (const { file, key } of batch) {
      client
        .inspect(file)
        .then((inventory) => update(key, { status: 'done', inventory }))
        .catch((err: Error) => update(key, { status: 'error', error: err.message }))
    }
  }

  function update(key: number, patch: Partial<Entry>) {
    const entry = entries.find((e) => e.key === key)
    if (entry) Object.assign(entry, patch)
  }

  function remove(key: number) {
    entries = entries.filter((e) => e.key !== key)
  }

  function clearAll() {
    entries = []
  }

  const REPO = 'https://github.com/phyxela/ozot'
</script>

<header class="topbar">
  <div class="inner">
    <span class="brand">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="4.5" />
        <circle cx="16" cy="16" r="4" fill="currentColor" />
      </svg>
      Ozot
    </span>
    <span class="local">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9.5h-13z" /></svg>
      Runs in your browser. Nothing is uploaded.
    </span>
  </div>
</header>

<main class="page">
  <section class="intro">
    <h1>Check a file before you share it</h1>
    <p>
      Photos and documents often carry information you can’t see: where a photo was taken, who wrote a document, or
      text that was deleted. Ozot lists what it finds and explains each item.
    </p>
  </section>

  <DropZone onfiles={addFiles} />

  {#if entries.length > 0}
    <section class="results" aria-live="polite" aria-labelledby="results-title">
      <div class="results-head">
        <h2 id="results-title">Results</h2>
        <button type="button" class="link-button" onclick={clearAll}>Clear all</button>
      </div>
      {#each entries as entry (entry.key)}
        <FileReport
          name={entry.name}
          status={entry.status}
          inventory={entry.inventory}
          error={entry.error}
          onremove={() => remove(entry.key)}
        />
      {/each}
    </section>
  {:else}
    <section class="how" aria-labelledby="how-title">
      <h2 id="how-title">How it works</h2>
      <ol>
        <li><strong>Add a file.</strong> It is read by your browser, on your device.</li>
        <li><strong>Review the results.</strong> Each finding says what it is and why it matters.</li>
        <li><strong>Clean it</strong> <span class="soon">(coming soon)</span>. Remove what you don’t want to share.</li>
      </ol>
    </section>
  {/if}
</main>

<footer class="footer">
  <div class="inner">
    <p>
      Ozot has no server: files are read on your device and never sent anywhere. It reports what it can detect and
      can’t guarantee a file contains nothing else.
    </p>
    <nav aria-label="About Ozot">
      <a href={`${REPO}/blob/main/PRIVACY.md`} rel="noopener noreferrer">Privacy</a>
      <a href={`${REPO}/blob/main/SECURITY.md`} rel="noopener noreferrer">Security</a>
      <a href="./third-party-licenses.md">Open-source licences</a>
      <a href={REPO} rel="noopener noreferrer">Source code</a>
      <a href={`${REPO}/blob/main/LICENSE`} rel="noopener noreferrer">AGPL-3.0</a>
    </nav>
  </div>
</footer>

<style>
  .inner,
  .page {
    max-width: 760px;
    margin: 0 auto;
    padding-left: 16px;
    padding-right: 16px;
  }

  /* Top bar: plain row with a bottom rule */
  .topbar {
    border-bottom: 1px solid var(--border);
    background: var(--panel);
    -webkit-backdrop-filter: var(--frost);
    backdrop-filter: var(--frost);
  }
  .topbar .inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    flex-wrap: wrap;
    min-height: 56px;
    padding-top: 8px;
    padding-bottom: 8px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 700;
    font-size: 1.1rem;
    color: var(--text);
  }
  .brand svg {
    width: 22px;
    height: 22px;
    color: var(--accent);
  }
  .local {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.85rem;
    color: var(--text-muted);
  }
  .local svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: var(--ok);
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  .page {
    padding-top: 40px;
    padding-bottom: 48px;
    min-height: calc(100vh - 57px - 120px);
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .intro h1 {
    margin: 0 0 10px;
    font-size: clamp(1.6rem, 4.5vw, 2.1rem);
    line-height: 1.2;
    letter-spacing: -0.015em;
    font-weight: 700;
  }
  .intro p {
    margin: 0;
    max-width: 62ch;
    color: var(--text-muted);
    font-size: 1.02rem;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 650;
  }

  .how ol {
    margin: 10px 0 0;
    padding-left: 1.3em;
    color: var(--text-muted);
    display: grid;
    gap: 6px;
  }
  .how strong {
    color: var(--text);
    font-weight: 600;
  }
  .soon {
    color: var(--text-muted);
    font-style: italic;
  }

  .results {
    display: grid;
    gap: 12px;
  }
  .results-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  .link-button {
    border: none;
    background: none;
    padding: 0;
    color: var(--accent);
    font-size: 0.9rem;
    font-weight: 500;
  }
  .link-button:hover {
    text-decoration: underline;
  }

  .footer {
    border-top: 1px solid var(--border);
    font-size: 0.82rem;
    color: var(--text-muted);
  }
  .footer .inner {
    padding-top: 20px;
    padding-bottom: 28px;
  }
  .footer p {
    margin: 0 0 8px;
    max-width: 70ch;
  }
  .footer nav {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
  }
  .footer a {
    text-decoration: none;
  }
  .footer a:hover {
    text-decoration: underline;
  }

  @media (max-width: 520px) {
    .page {
      padding-top: 28px;
    }
  }
</style>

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

  const REPO = 'https://github.com/phyxela/ozot'
</script>

<div class="page">
  <header class="masthead glass">
    <div class="brand">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <defs>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#8fb6ff" />
            <stop offset="1" stop-color="#1d5bd8" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="12" fill="none" stroke="url(#ring)" stroke-width="4.5" />
        <circle cx="16" cy="16" r="4" fill="#1d5bd8" />
      </svg>
      <span>Ozot</span>
    </div>
    <p class="private">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9.5h-13z" /></svg>
      Files never leave your device
    </p>
  </header>

  <main>
    {#if entries.length === 0}
      <section class="hero">
        <p class="eyebrow">Private file inspector</p>
        <h1>See what your files reveal <span>before you share them.</span></h1>
        <p class="lede">
          Photos can carry the exact place they were taken. Documents remember who wrote them and what was deleted.
          Ozot finds it, explains it in plain words, and helps you remove it.
        </p>
        <ul class="promises">
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z" /></svg>
            Nothing is uploaded
          </li>
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM3 3l18 18" /></svg>
            No tracking, no account
          </li>
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16v10H9l-5 4z" /></svg>
            Explained in plain words
          </li>
        </ul>
      </section>
    {/if}

    <DropZone onfiles={addFiles} compact={entries.length > 0} />

    {#if entries.length > 0}
      <section class="results" aria-live="polite" aria-label="Results">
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
    {/if}
  </main>

  <footer class="glass">
    <p>
      Ozot runs entirely in your browser. There is no server: your files are read on your device and nothing is sent
      anywhere. Ozot shows what it can detect, but can’t guarantee a file contains nothing else.
    </p>
    <nav aria-label="About Ozot">
      <a href={`${REPO}/blob/main/PRIVACY.md`} rel="noopener noreferrer">Privacy</a>
      <a href={`${REPO}/blob/main/SECURITY.md`} rel="noopener noreferrer">Security</a>
      <a href="./third-party-licenses.md">Open-source licences</a>
      <a href={REPO} rel="noopener noreferrer">Source code</a>
      <a href={`${REPO}/blob/main/LICENSE`} rel="noopener noreferrer">Free software (AGPL-3.0)</a>
    </nav>
  </footer>
</div>

<style>
  .page {
    max-width: 800px;
    margin: 0 auto;
    padding: 20px 16px 32px;
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    gap: 28px;
  }

  /* Header: a floating glass bar */
  .masthead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 10px 14px 10px 16px;
    border-radius: 999px;
    position: sticky;
    top: 12px;
    z-index: 10;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 9px;
    font-weight: 750;
    font-size: 1.2rem;
    letter-spacing: -0.02em;
    color: var(--blue-950);
  }
  .brand svg {
    width: 28px;
    height: 28px;
  }
  .private {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    padding: 5px 12px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.82rem;
    font-weight: 600;
  }
  .private svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  /* Hero */
  .hero {
    padding: 28px 4px 6px;
  }
  .eyebrow {
    margin: 0 0 14px;
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--accent);
  }
  h1 {
    margin: 0 0 16px;
    font-size: clamp(2rem, 6vw, 3.25rem);
    line-height: 1.06;
    letter-spacing: -0.035em;
    font-weight: 780;
    color: var(--blue-950);
    text-wrap: balance;
  }
  h1 span {
    display: block;
    background: linear-gradient(100deg, var(--blue-600) 10%, var(--blue-300) 95%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
  .lede {
    margin: 0;
    max-width: 58ch;
    font-size: 1.08rem;
    color: var(--text-muted);
  }
  .promises {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    list-style: none;
    padding: 0;
    margin: 22px 0 0;
  }
  .promises li {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 7px 13px;
    border-radius: 999px;
    background: var(--glass);
    border: 1px solid var(--glass-border);
    -webkit-backdrop-filter: var(--blur);
    backdrop-filter: var(--blur);
    font-size: 0.86rem;
    font-weight: 550;
    color: var(--text);
  }
  .promises svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.9;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  .results {
    display: grid;
    gap: 16px;
  }

  footer {
    padding: 18px 20px;
    font-size: 0.82rem;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  footer p {
    margin: 0 0 10px;
    max-width: 70ch;
  }
  footer nav {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
  }
  footer a {
    font-weight: 600;
    text-decoration: none;
  }
  footer a:hover {
    text-decoration: underline;
  }

  @media (prefers-color-scheme: dark) {
    .brand,
    h1 {
      color: var(--text);
    }
  }

  @media (max-width: 520px) {
    .masthead {
      border-radius: var(--radius-sm);
    }
    .hero {
      padding-top: 12px;
    }
  }
</style>

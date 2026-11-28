<script lang="ts">
  import type { Inventory, Severity } from '../core/types'

  interface Props {
    name: string
    status: 'inspecting' | 'done' | 'error'
    inventory?: Inventory
    error?: string
    onremove: () => void
  }
  let { name, status, inventory, error, onremove }: Props = $props()

  const SEVERITY_LABEL: Record<Severity, string> = {
    critical: 'Sensitive',
    warning: 'Worth checking',
    info: 'Good to know',
  }

  const counts = $derived.by(() => {
    const c = { critical: 0, warning: 0, info: 0 }
    for (const f of inventory?.findings ?? []) c[f.severity]++
    return c
  })

  function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    const units = ['KB', 'MB', 'GB']
    let value = bytes / 1024
    let i = 0
    while (value >= 1024 && i < units.length - 1) {
      value /= 1024
      i++
    }
    return `${value.toFixed(value < 10 ? 1 : 0)} ${units[i]}`
  }
</script>

<article class="card glass" aria-busy={status === 'inspecting'}>
  <header>
    <span class="file-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d="M6.5 3h7l4 4v14h-11zM13.5 3v4h4" /></svg>
    </span>
    <div class="file">
      <h2 title={name}>{name}</h2>
      {#if inventory}
        <p class="meta">{inventory.format.label} · {formatSize(inventory.file.size)}</p>
      {:else if status === 'inspecting'}
        <p class="meta scanning">Looking inside…</p>
      {:else}
        <p class="meta">Couldn’t be read</p>
      {/if}
    </div>
    <button type="button" class="remove" onclick={onremove} aria-label={`Remove ${name}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button>
  </header>

  {#if status === 'error'}
    <p class="error">{error}</p>
  {:else if inventory}
    <div class="summary">
      {#if counts.critical}<span class="pill critical">{counts.critical} sensitive</span>{/if}
      {#if counts.warning}<span class="pill warning">{counts.warning} worth checking</span>{/if}
      {#if !counts.critical && !counts.warning}<span class="pill ok">Nothing sensitive found so far</span>{/if}
    </div>

    <ul class="findings">
      {#each inventory.findings as finding (finding.id)}
        <li class="finding {finding.severity}">
          <span class="badge">{SEVERITY_LABEL[finding.severity]}</span>
          <h3>{finding.title}</h3>
          <p>{finding.explanation}</p>
          {#if finding.raw}
            <details>
              <summary>Technical details</summary>
              <dl>
                {#each Object.entries(finding.raw) as [key, value] (key)}
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                {/each}
              </dl>
            </details>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</article>

<style>
  .card {
    padding: 18px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .file-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 12px;
    background: linear-gradient(145deg, var(--blue-100), rgb(255 255 255 / 0.6));
    border: 1px solid var(--glass-border);
  }
  .file-icon svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: var(--blue-600);
    stroke-width: 1.7;
    stroke-linejoin: round;
  }
  .file {
    flex: 1;
    min-width: 0;
  }
  h2 {
    margin: 0;
    font-size: 1.02rem;
    font-weight: 680;
    letter-spacing: -0.01em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    margin: 1px 0 0;
    color: var(--text-muted);
    font-size: 0.86rem;
  }
  .scanning {
    color: var(--accent);
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.45;
    }
  }
  .remove {
    flex: none;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 1px solid transparent;
    border-radius: 50%;
    background: none;
    color: var(--text-muted);
  }
  .remove svg {
    width: 16px;
    height: 16px;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .remove:hover {
    background: var(--glass-strong);
    border-color: var(--glass-border);
    color: var(--text);
  }

  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 16px 0 14px;
  }
  .pill {
    font-size: 0.8rem;
    font-weight: 650;
    padding: 4px 11px;
    border-radius: 999px;
    border: 1px solid transparent;
  }
  .pill.critical {
    background: var(--critical-glass);
    color: var(--critical);
    border-color: rgb(194 37 59 / 0.18);
  }
  .pill.warning {
    background: var(--warning-glass);
    color: var(--warning);
    border-color: rgb(168 90 0 / 0.18);
  }
  .pill.ok {
    background: rgb(24 121 78 / 0.1);
    color: var(--ok);
    border-color: rgb(24 121 78 / 0.18);
  }

  .findings {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 10px;
  }
  .finding {
    position: relative;
    padding: 13px 15px 13px 19px;
    border-radius: var(--radius-sm);
    background: var(--info-glass);
    border: 1px solid var(--glass-border);
    overflow: hidden;
  }
  .finding::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 4px;
    background: var(--blue-500);
  }
  .finding.critical {
    background: var(--critical-glass);
  }
  .finding.critical::before {
    background: var(--critical);
  }
  .finding.warning {
    background: var(--warning-glass);
  }
  .finding.warning::before {
    background: var(--warning);
  }
  .badge {
    font-size: 0.7rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--info);
  }
  .critical .badge {
    color: var(--critical);
  }
  .warning .badge {
    color: var(--warning);
  }
  h3 {
    margin: 2px 0 4px;
    font-size: 0.98rem;
    font-weight: 650;
  }
  .finding p {
    margin: 0;
    font-size: 0.9rem;
  }
  details {
    margin-top: 8px;
    font-size: 0.85rem;
  }
  summary {
    color: var(--accent);
    font-weight: 550;
    cursor: pointer;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 3px 14px;
    margin: 8px 0 0;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--glass-strong);
    font-family: ui-monospace, 'SF Mono', 'JetBrains Mono', Menlo, monospace;
    font-size: 0.8rem;
  }
  dt {
    color: var(--text-muted);
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .error {
    margin: 14px 0 0;
    padding: 12px 14px;
    border-radius: var(--radius-sm);
    background: var(--critical-glass);
    color: var(--critical);
    font-size: 0.9rem;
  }

  @media (prefers-color-scheme: dark) {
    .file-icon {
      background: var(--accent-soft);
    }
    .file-icon svg {
      stroke: var(--blue-300);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .scanning {
      animation: none;
    }
  }
</style>

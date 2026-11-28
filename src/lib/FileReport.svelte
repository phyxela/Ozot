<script lang="ts">
  import type { Inventory, Severity } from '../core/types'
  import Preview from './Preview.svelte'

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
    info: 'Note',
  }

  const summary = $derived.by(() => {
    const c = { critical: 0, warning: 0, info: 0 }
    for (const f of inventory?.findings ?? []) c[f.severity]++
    const parts: string[] = []
    if (c.critical) parts.push(`${c.critical} sensitive`)
    if (c.warning) parts.push(`${c.warning} worth checking`)
    if (c.info) parts.push(`${c.info} ${c.info === 1 ? 'note' : 'notes'}`)
    const level: Severity | 'ok' = c.critical ? 'critical' : c.warning ? 'warning' : 'ok'
    return { text: parts.join(' · ') || 'Nothing found', level }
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

<article class="card panel" aria-busy={status === 'inspecting'}>
  <header>
    <div class="file">
      <h3 title={name}>{name}</h3>
      <p class="meta">
        {#if inventory}
          {inventory.format.label} · {formatSize(inventory.file.size)}
        {:else if status === 'inspecting'}
          Checking…
        {:else}
          Couldn’t be read
        {/if}
      </p>
    </div>
    {#if inventory}
      <span class="status {summary.level}">{summary.text}</span>
    {/if}
    <button type="button" class="remove" onclick={onremove} aria-label={`Remove ${name}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button>
  </header>

  {#if status === 'error'}
    <p class="error">{error}</p>
  {:else if inventory}
    <ul class="findings">
      {#each inventory.findings as finding (finding.id)}
        <li class="finding {finding.severity}">
          <p class="label">{SEVERITY_LABEL[finding.severity]}</p>
          <h4>{finding.title}</h4>
          <p class="text">{finding.explanation}</p>
          {#if finding.preview}
            <Preview mime={finding.preview.mime} bytes={finding.preview.bytes} alt={finding.preview.alt} />
          {/if}
          {#if finding.link}
            <p class="outlink">
              <a href={finding.link.href} target="_blank" rel="noopener noreferrer">{finding.link.label}</a>
            </p>
          {/if}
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
    overflow: hidden;
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 12px 12px 16px;
    border-bottom: 1px solid var(--border);
  }
  .file {
    flex: 1;
    min-width: 0;
  }
  h3 {
    margin: 0;
    font-size: 0.98rem;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    margin: 0;
    font-size: 0.84rem;
    color: var(--text-muted);
  }
  .status {
    flex: none;
    font-size: 0.84rem;
    font-weight: 600;
    color: var(--ok);
  }
  .status.warning {
    color: var(--warning);
  }
  .status.critical {
    color: var(--critical);
  }
  .remove {
    flex: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--text-muted);
  }
  .remove svg {
    width: 15px;
    height: 15px;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .remove:hover {
    border-color: var(--border);
    color: var(--text);
  }

  .findings {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .finding {
    padding: 12px 16px 14px;
    border-left: 3px solid transparent;
  }
  .finding + .finding {
    border-top: 1px solid var(--border);
  }
  .finding.critical {
    border-left-color: var(--critical);
  }
  .finding.warning {
    border-left-color: var(--warning);
  }
  .label {
    margin: 0;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--info);
  }
  .critical .label {
    color: var(--critical);
  }
  .warning .label {
    color: var(--warning);
  }
  h4 {
    margin: 1px 0 3px;
    font-size: 0.96rem;
    font-weight: 600;
  }
  .text {
    margin: 0;
    font-size: 0.9rem;
    max-width: 70ch;
  }
  .outlink {
    margin: 6px 0 0;
    font-size: 0.86rem;
  }
  details {
    margin-top: 6px;
    font-size: 0.84rem;
  }
  summary {
    color: var(--accent);
    cursor: pointer;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 2px 14px;
    margin: 6px 0 0;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--panel-solid);
    font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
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
    margin: 0;
    padding: 12px 16px;
    color: var(--critical);
    font-size: 0.9rem;
  }

  @media (max-width: 520px) {
    header {
      flex-wrap: wrap;
    }
    .status {
      order: 3;
      width: 100%;
    }
  }
</style>

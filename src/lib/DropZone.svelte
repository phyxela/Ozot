<script lang="ts">
  interface Props {
    onfiles: (files: File[]) => void
    compact?: boolean
  }
  let { onfiles, compact = false }: Props = $props()

  let dragging = $state(false)
  let input: HTMLInputElement

  function handleDrop(event: DragEvent) {
    event.preventDefault()
    dragging = false
    const files = Array.from(event.dataTransfer?.files ?? [])
    if (files.length) onfiles(files)
  }

  function handleChange() {
    const files = Array.from(input.files ?? [])
    if (files.length) onfiles(files)
    input.value = ''
  }
</script>

<svelte:window ondragover={(e) => e.preventDefault()} ondrop={(e) => e.preventDefault()} />

<button
  type="button"
  class="zone glass"
  class:dragging
  class:compact
  onclick={() => input.click()}
  ondragenter={(e) => {
    e.preventDefault()
    dragging = true
  }}
  ondragover={(e) => e.preventDefault()}
  ondragleave={(e) => {
    if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) dragging = false
  }}
  ondrop={handleDrop}
>
  <span class="inner">
    <span class="orb" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d="M12 15.5V4.5m0 0-4.2 4.2M12 4.5l4.2 4.2M4.5 14.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" />
      </svg>
    </span>
    {#if compact}
      <span class="title">Drop more files, or click to choose</span>
    {:else}
      <span class="title">Drop a file to see what it reveals</span>
      <span class="hint">or click to choose · photos, PDFs and Word documents</span>
    {/if}
  </span>
</button>
<input bind:this={input} type="file" multiple class="visually-hidden" tabindex="-1" onchange={handleChange} />

<style>
  .zone {
    display: block;
    width: 100%;
    padding: 10px;
    text-align: center;
    transition:
      transform 0.2s ease,
      box-shadow 0.2s ease,
      background 0.2s ease;
  }
  .inner {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 52px 20px;
    border-radius: calc(var(--radius) - 8px);
    border: 1.5px dashed rgb(47 111 240 / 0.32);
    transition:
      border-color 0.2s ease,
      background 0.2s ease;
  }
  .zone:hover,
  .zone.dragging {
    transform: translateY(-2px);
    background: var(--glass-strong);
  }
  .zone:hover .inner,
  .zone.dragging .inner {
    border-color: var(--blue-500);
    background: var(--accent-soft);
  }
  .zone.dragging .orb {
    transform: scale(1.08);
  }
  .orb {
    display: grid;
    place-items: center;
    width: 60px;
    height: 60px;
    margin-bottom: 8px;
    border-radius: 50%;
    background: linear-gradient(145deg, var(--blue-500), var(--blue-800));
    box-shadow:
      0 1px 0 rgb(255 255 255 / 0.5) inset,
      0 10px 24px -8px rgb(29 91 216 / 0.6);
    transition: transform 0.2s ease;
  }
  .orb svg {
    width: 28px;
    height: 28px;
    fill: none;
    stroke: #fff;
    stroke-width: 1.9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .title {
    font-size: 1.12rem;
    font-weight: 680;
    letter-spacing: -0.01em;
  }
  .hint {
    color: var(--text-muted);
    font-size: 0.9rem;
  }

  .compact .inner {
    flex-direction: row;
    justify-content: center;
    gap: 12px;
    padding: 14px;
  }
  .compact .orb {
    width: 36px;
    height: 36px;
    margin: 0;
  }
  .compact .orb svg {
    width: 18px;
    height: 18px;
  }
  .compact .title {
    font-size: 0.95rem;
    font-weight: 600;
  }

  @media (prefers-reduced-motion: reduce) {
    .zone,
    .orb {
      transition: none;
    }
    .zone:hover,
    .zone.dragging {
      transform: none;
    }
  }
  @media (max-width: 480px) {
    .inner {
      padding: 36px 14px;
    }
  }
</style>

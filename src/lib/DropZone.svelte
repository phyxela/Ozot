<script lang="ts">
  interface Props {
    onfiles: (files: File[]) => void
  }
  let { onfiles }: Props = $props()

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

<section
  class="zone panel"
  class:dragging
  aria-label="Add files"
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
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 3.5h7l4 4v13H7zM14 3.5v4h4M12.5 17.5v-6m0 0-2.5 2.5m2.5-2.5 2.5 2.5" />
  </svg>
  <div class="text">
    <p class="title">{dragging ? 'Drop to check these files' : 'Drag files here'}</p>
    <p class="hint">JPEG, PNG, WebP, HEIC, AVIF, PDF or Word (.docx), up to 512 MB</p>
  </div>
  <button type="button" class="button" onclick={() => input.click()}>Choose files</button>
  <input bind:this={input} type="file" multiple class="visually-hidden" tabindex="-1" onchange={handleChange} />
</section>

<style>
  .zone {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 22px 20px;
    border-style: dashed;
    border-color: var(--border-strong);
  }
  .zone.dragging {
    border-color: var(--accent);
    border-style: solid;
    background: var(--accent-tint);
  }
  .icon {
    flex: none;
    width: 36px;
    height: 36px;
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  .title {
    margin: 0;
    font-weight: 600;
    font-size: 1rem;
  }
  .hint {
    margin: 2px 0 0;
    font-size: 0.85rem;
    color: var(--text-muted);
  }
  @media (max-width: 520px) {
    .zone {
      flex-wrap: wrap;
    }
    .zone .button {
      width: 100%;
      justify-content: center;
    }
  }
</style>

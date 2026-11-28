<script lang="ts">
  /** Shows an image found inside a file. The bytes never leave the page: they're shown through a local blob: URL. */
  interface Props {
    mime: string
    bytes: Uint8Array
    alt: string
  }
  let { mime, bytes, alt }: Props = $props()

  // Only formats browsers decode safely as images; never SVG (it can carry scripts).
  const SAFE = new Set(['image/jpeg', 'image/png', 'image/webp'])

  let url = $state<string | undefined>()
  $effect(() => {
    if (!SAFE.has(mime)) return
    const u = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }))
    url = u
    return () => URL.revokeObjectURL(u)
  })
</script>

{#if url}
  <figure>
    <img src={url} {alt} />
    <figcaption>Found inside the file</figcaption>
  </figure>
{/if}

<style>
  figure {
    margin: 10px 0 0;
    display: inline-block;
  }
  img {
    display: block;
    max-width: min(100%, 320px);
    max-height: 240px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--panel-solid);
  }
  figcaption {
    margin-top: 4px;
    font-size: 0.78rem;
    color: var(--text-muted);
  }
</style>

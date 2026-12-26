<script lang="ts">
  import { onDestroy } from 'svelte';
  import QRCode from 'qrcode';
  import { pipeline, resetPipeline } from '$lib/highlights/pipeline.svelte';

  let qrDataUrl = $state<string | null>(null);

  onDestroy(resetPipeline);

  $effect(() => {
    if (!pipeline.landingUrl) return;
    QRCode.toDataURL(pipeline.landingUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#221b16', light: '#ffffff' }
    })
      .then((url) => (qrDataUrl = url))
      .catch((e) => console.error('QR generation failed', e));
  });

  const status = $derived.by(() => {
    switch (pipeline.stage) {
      case 'recording':
        return 'Filming your reaction…';
      case 'clipping':
        return `Making clip ${Math.min(pipeline.highlights.length + 1, pipeline.totalClips)} of ${pipeline.totalClips}…`;
      case 'uploading':
        return 'Saving your clips…';
      case 'ready':
        return 'Scan to get your clips. They last until 10 newer games are played.';
      case 'local':
        return "Your clips couldn't be uploaded. Save them on this device instead.";
      case 'none':
        return 'No highlights this time. Big reactions make the best clips!';
    }
  });
</script>

<section
  class="w-full rounded-2xl border-2 p-5 backdrop-blur-md"
  style="background: rgba(255,255,255,0.08); border-color: var(--color-primary);"
>
  <h3 class="font-display mb-3 text-center text-xl tracking-wide">Your highlights</h3>

  {#if pipeline.stage === 'ready' && qrDataUrl}
    <img
      src={qrDataUrl}
      alt="QR code for your highlight clips"
      class="mx-auto mb-3 w-44 rounded bg-white p-1"
    />
  {/if}
  <p class="text-center text-sm opacity-80" aria-live="polite">{status}</p>

  {#if pipeline.highlights.length > 0}
    <ul class="mt-4 flex justify-center gap-3">
      {#each pipeline.highlights as h (h.url)}
        <li class="flex w-1/3 flex-col gap-2">
          <img src={h.url} alt={h.caption} class="w-full rounded-lg" />
          <span class="text-center text-sm">{h.caption}</span>
          {#if pipeline.stage === 'local'}
            <a
              href={h.url}
              download="snap-solve-{h.kind}.gif"
              class="flex min-h-11 items-center justify-center rounded-xl border-2 text-sm"
              style="border-color: var(--color-primary); color: var(--color-primary);">Save</a
            >
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

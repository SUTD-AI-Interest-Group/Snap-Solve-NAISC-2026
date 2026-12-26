<script lang="ts">
  import QRCode from 'qrcode';
  import { pipeline } from '$lib/highlights/pipeline.svelte';

  let qrDataUrl = $state<string | null>(null);

  $effect(() => {
    if (!pipeline.landingUrl) return;
    QRCode.toDataURL(pipeline.landingUrl, {
      width: 480,
      margin: 1,
      color: { dark: '#221b16', light: '#ffffff' }
    })
      .then((url) => (qrDataUrl = url))
      .catch((e) => console.error('QR generation failed', e));
  });

  const text = $derived.by(() => {
    switch (pipeline.stage) {
      case 'recording':
      case 'clipping':
        return { title: 'Making your clips…', detail: 'The QR code will appear here.' };
      case 'uploading':
        return { title: 'Saving your clips…', detail: 'The QR code will appear here.' };
      case 'ready':
        return { title: 'Scan to keep your clips', detail: 'You can download them for 24 hours.' };
      case 'local':
        return {
          title: 'Save your clips here',
          detail: "They couldn't be uploaded, so they're only on this device."
        };
      case 'none':
        return { title: 'No clips this time', detail: 'Big reactions make the best ones!' };
    }
  });
  const waiting = $derived(
    pipeline.stage !== 'local' && pipeline.stage !== 'none' && !(pipeline.landingUrl && qrDataUrl)
  );
</script>

<!-- Side by side on an upright tablet, so the QR code shows without scrolling. -->
<div
  class="flex w-full items-center justify-center gap-6 text-center portrait:gap-8 portrait:text-left landscape:max-w-md landscape:flex-col"
>
  {#if waiting}
    <div class="waiting code aspect-square rounded-3xl" aria-hidden="true"></div>
  {:else if pipeline.stage === 'ready'}
    <img
      src={qrDataUrl}
      alt="QR code for your highlight clips"
      class="code rounded-3xl bg-white p-3"
    />
  {/if}

  <div class="flex min-w-0 flex-col gap-6 landscape:w-full">
    <div aria-live="polite">
      <h3 class="font-display text-3xl leading-tight md:text-4xl">{text.title}</h3>
      <p class="mt-2 text-lg font-medium">{text.detail}</p>
    </div>

    {#if pipeline.highlights.length > 0}
      <ul class="flex w-full gap-3 landscape:justify-center">
        {#each pipeline.highlights as h (h.url)}
          <li class="flex w-1/3 min-w-0 flex-col gap-2">
            <img src={h.url} alt={h.caption} class="aspect-video w-full rounded-xl object-cover" />
            {#if pipeline.stage === 'local'}
              <a
                href={h.url}
                download="snap-solve-{h.kind}.gif"
                class="save font-display flex min-h-11 items-center justify-center rounded-xl text-lg"
                >Save</a
              >
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  .code {
    width: min(24rem, 36dvh, 36vw);
    flex-shrink: 0;
  }
  .waiting {
    background: color-mix(in oklab, var(--color-bg) 55%, transparent);
    animation: breathe 1600ms ease-in-out infinite alternate;
  }
  .save {
    background: var(--color-ink);
    color: var(--color-bg);
  }
  .save:active {
    transform: translateY(2px);
  }
  .save:focus-visible {
    outline: 3px solid var(--color-bg);
    outline-offset: 2px;
  }
  @keyframes breathe {
    from {
      opacity: 0.5;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .waiting {
      animation: none;
    }
  }
</style>

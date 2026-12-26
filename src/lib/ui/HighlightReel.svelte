<script lang="ts">
  import { pipeline } from '$lib/highlights/pipeline.svelte';
  import { Button } from '$lib/components/ui/button';
  import { fade } from 'svelte/transition';

  let { winnerLabel, onfinish }: { winnerLabel: string; onfinish: () => void } = $props();

  /** Move on if the next clip never comes, for example because the camera stopped. */
  const MAX_WAIT_MS = 20_000;

  let index = $state(0);
  const clip = $derived(pipeline.highlights[index]);
  const moreComing = $derived(pipeline.stage === 'recording' || pipeline.stage === 'clipping');
  /** The clip on screen. Its time starts once the picture has loaded. */
  let playing = $state<string | null>(null);

  $effect(() => {
    if (clip) {
      if (playing !== clip.url) return;
      const timer = setTimeout(() => index++, clip.durationMs);
      return () => clearTimeout(timer);
    }
    if (!moreComing) return onfinish();
    const timer = setTimeout(onfinish, MAX_WAIT_MS);
    return () => clearTimeout(timer);
  });
</script>

<div class="z-10 flex w-full flex-col items-center gap-5 px-6">
  <header class="text-center">
    <h2 class="font-display text-6xl md:text-7xl">Game over</h2>
    <p class="mt-2 text-2xl" style="color: var(--color-accent);">{winnerLabel}</p>
  </header>

  <!-- Sized up front so the page doesn't jump between clips. -->
  <div
    class="relative flex aspect-video w-[min(100%,48rem,calc(55dvh*16/9))] items-center justify-center overflow-hidden rounded-2xl border-4 bg-black/60"
    style="border-color: var(--color-primary);"
  >
    {#if clip}
      {#key clip.url}
        <img
          in:fade={{ duration: 250 }}
          src={clip.url}
          alt={clip.caption}
          class="absolute inset-0 h-full w-full object-contain"
          onload={() => (playing = clip?.url ?? null)}
          onerror={() => index++}
        />
      {/key}
    {:else}
      <p class="px-6 text-center text-2xl" aria-live="polite">
        {pipeline.stage === 'recording' ? 'Filming your reaction…' : 'Making the last clip…'}
      </p>
    {/if}
  </div>
  <p class="min-h-8 text-center text-2xl">{clip?.caption ?? ''}</p>

  <Button size="lg" variant="outline" onclick={onfinish}>Skip</Button>
</div>

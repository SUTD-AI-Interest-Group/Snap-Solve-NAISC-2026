<script lang="ts">
  import { onMount } from 'svelte';
  import { drawStickers } from '$lib/render/drawStickers';
  import { endRecap, pipeline, type RecapMoment } from '$lib/highlights/pipeline.svelte';

  let {
    winnerLabel,
    colour,
    onfinish
  }: { winnerLabel: string; colour: string; onfinish: () => void } = $props();

  /** How long the "Game over" card stays up before the first clip. */
  const TITLE_MS = 2200;
  /** Move on if the next clip never comes, for example because the camera stopped. */
  const MAX_WAIT_MS = 20_000;
  /** How much a clip may be cropped to fill the screen without cutting into the puzzles. */
  const MAX_CROP = 1.04;
  const WIPE_COLOURS = ['var(--color-p2)', 'var(--color-accent-yellow)', 'var(--color-p1)'];
  const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)';

  /** Which clip is on screen; -1 is the "Game over" card. */
  let at = $state(-1);
  const clip = $derived(pipeline.recap[at]);
  const moreComing = $derived(!pipeline.recapComplete && pipeline.stage !== 'none');
  const total = $derived(pipeline.recap.length + (moreComing ? 1 : 0));
  /** True once the clip on screen has loaded and started. */
  let playing = $state(false);
  /** True once what's on screen has had its time. */
  let timeUp = $state(false);

  let width = $state(0);
  let height = $state(0);
  let picture = $state({ w: 16, h: 9 });
  const size = $derived.by(() => {
    const [x, y] = [width / picture.w, height / picture.h];
    const scale = Math.min(Math.max(x, y), Math.min(x, y) * MAX_CROP);
    return { w: picture.w * scale, h: picture.h * scale };
  });

  let wipe: HTMLDivElement;
  let wipeColour = $state('');
  let leaving = false;
  let gone = false;

  onMount(() => {
    const timer = setTimeout(() => (timeUp = true), TITLE_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
      endRecap();
    };
  });

  $effect(() => {
    if (!playing || !clip) return;
    const timer = setTimeout(() => (timeUp = true), clip.durationMs);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (!timeUp) return;
    if (pipeline.recap[at + 1]) return void next();
    if (!moreComing) return void finish();
    const timer = setTimeout(finish, MAX_WAIT_MS);
    return () => clearTimeout(timer);
  });

  /** Slide the colour panel across the screen: in to cover it, out to reveal it. */
  async function slide(from: string, to: string) {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frames = still
      ? { transform: ['none', 'none'], opacity: from === '0%' ? [1, 0] : [0, 1] }
      : { transform: [`translateX(${from})`, `translateX(${to})`], opacity: [1, 1] };
    const duration = still ? 150 : 420;
    // Rejects if the screen closes halfway, when there's nothing left to do.
    await wipe
      .animate(frames, { duration, easing: EASE, fill: 'forwards' })
      .finished.catch(() => {});
  }

  async function next() {
    timeUp = false;
    wipeColour = WIPE_COLOURS[(at + 1) % WIPE_COLOURS.length];
    await slide('-100%', '0%');
    if (gone || leaving) return;
    playing = false;
    at++;
  }

  /** Show a moment's frames at the pace they were filmed, skipping any that are late. */
  function play(canvas: HTMLCanvasElement, { frames }: RecapMoment) {
    let stopped = false;
    const run = async () => {
      let startedAt = 0;
      for (const [i, { tMs, image, overlay }] of frames.entries()) {
        const dueMs = tMs - frames[0].tMs;
        const nextMs = (frames[i + 1]?.tMs ?? Infinity) - frames[0].tMs;
        if (i > 0 && performance.now() - startedAt > nextMs) continue;
        const bitmap = await createImageBitmap(image);
        if (i > 0) await new Promise((r) => setTimeout(r, startedAt + dueMs - performance.now()));
        if (stopped) return bitmap.close();
        // Switching cameras mid-game can change the frame size.
        if (canvas.width !== bitmap.width) canvas.width = bitmap.width;
        if (canvas.height !== bitmap.height) canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(bitmap, 0, 0);
        if (ctx && overlay) drawStickers(ctx, overlay);
        picture = { w: bitmap.width, h: bitmap.height };
        bitmap.close();
        if (i > 0) continue;
        startedAt = performance.now();
        started();
      }
    };
    run().catch((e) => {
      console.warn('a moment could not be replayed:', e);
      if (!stopped) timeUp = true;
    });
    return { destroy: () => (stopped = true) };
  }

  function started() {
    playing = true;
    if (!leaving) slide('0%', '100%');
  }

  /** Cover the screen in the final screen's background, then hand over to it. */
  async function finish() {
    if (leaving) return;
    leaving = true;
    wipeColour = 'var(--color-bg)';
    await slide('-100%', '0%');
    if (!gone) onfinish();
  }
</script>

<!-- Hallmark · genre: playful · screen: full-screen recap · theme: project tokens (src/app.css) -->
<section
  class="reel absolute inset-0 z-40 overflow-hidden"
  aria-label="Highlights"
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  {#if at < 0}
    <div
      class="flex h-full flex-col items-center justify-center gap-4 px-6 text-center"
      style="background: {colour}; color: var(--color-ink);"
    >
      <h2 class="title font-display min-w-0 text-[clamp(4rem,15vw,13rem)] leading-none">
        Game over
      </h2>
      <p class="subtitle text-3xl font-semibold [overflow-wrap:anywhere] md:text-5xl">
        {winnerLabel}
      </p>
      <p class="mt-6 min-h-8 text-xl font-medium md:text-2xl" aria-live="polite">
        {#if timeUp && moreComing}Filming your reaction…{/if}
      </p>
    </div>
  {:else}
    {#if clip}
      {#key at}
        <canvas
          use:play={clip}
          aria-hidden="true"
          class="absolute top-1/2 left-1/2 max-w-none -translate-x-1/2 -translate-y-1/2"
          style="width: {size.w}px; height: {size.h}px;"
        ></canvas>
      {/key}
    {/if}

    <p
      class="label font-display absolute top-4 left-1/2 flex h-14 -translate-x-1/2 items-center rounded-2xl px-6 text-2xl whitespace-nowrap"
    >
      Game over
    </p>
    <button
      class="skip font-display absolute top-4 right-20 flex h-14 items-center rounded-2xl px-6 text-xl"
      onclick={finish}>Skip</button
    >

    <!-- Kept to the middle, because both puzzles are in the clip's lower corners. -->
    {#if clip}
      <p
        class="caption font-display absolute bottom-10 left-1/2 w-max max-w-[46%] -translate-x-1/2 rounded-3xl px-7 py-4 text-center text-3xl leading-tight text-balance [overflow-wrap:anywhere] md:text-5xl"
        aria-live="polite"
      >
        {clip.caption}
      </p>
    {/if}
    <div class="absolute inset-x-4 bottom-3 flex gap-2" aria-hidden="true">
      {#each { length: total } as _, i (i)}
        <div class="track h-2 flex-1 overflow-hidden rounded-full">
          {#if i < at}
            <div class="h-full" style="background: {colour};"></div>
          {:else if i === at && playing && clip}
            <div
              class="fill h-full"
              style="background: {colour}; animation-duration: {clip.durationMs}ms;"
            ></div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}

  <div
    bind:this={wipe}
    class="pointer-events-none absolute inset-0"
    style="background: {wipeColour}; transform: translateX(-100%);"
  ></div>
</section>

<style>
  .reel {
    background: var(--color-ink);
    color: var(--color-bg);
    animation: rise 520ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .title,
  .subtitle {
    animation: settle 520ms cubic-bezier(0.16, 1, 0.3, 1) 260ms backwards;
  }
  .subtitle {
    animation-delay: 380ms;
  }
  .label {
    background: var(--color-ink);
    color: var(--color-bg);
  }
  .skip {
    background: var(--color-bg);
    color: var(--color-ink);
  }
  .caption {
    background: var(--color-accent-yellow);
    color: var(--color-ink);
  }
  .skip:active {
    transform: translateY(2px);
  }
  .skip:focus-visible {
    outline: 3px solid var(--color-accent-yellow);
    outline-offset: 2px;
  }
  .track {
    background: color-mix(in oklab, var(--color-ink) 60%, var(--color-bg));
  }
  .fill {
    transform-origin: left;
    animation: fill linear both;
  }
  @keyframes rise {
    from {
      transform: translateY(100%);
    }
  }
  @keyframes settle {
    from {
      opacity: 0;
      transform: translateY(40px);
    }
  }
  @keyframes fill {
    from {
      transform: scaleX(0);
    }
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .reel,
    .title,
    .subtitle {
      animation: appear 150ms linear;
    }
  }
</style>

<script lang="ts">
  import { game, camera } from '$lib/store.svelte';
  import { isHandsPhase, type Winner } from '$lib/game/state';
  import { dev } from '$lib/dev/dev.svelte';
  import { reactionStats } from '$lib/highlights/session';
  import { trackingStats } from '$lib/vision/tracking';
  import { SCENES, sceneOf, neighbour, finishSolve, type SceneId } from '$lib/dev/scenes';

  let { onjump }: { onjump: (_id: SceneId) => void } = $props();

  let open = $state(true);
  const current = $derived(sceneOf(game.state, dev.final));
  const previous = $derived(neighbour(current, -1));
  const next = $derived(neighbour(current, 1));

  $effect(() => {
    if (game.state.phase !== 'result') dev.final = false;
  });

  let speed = $state('');
  let reactions = $state<string[]>([]);

  // Live face scores, for tuning the limits in expressions.ts on real players.
  $effect(() => {
    const timer = setInterval(() => {
      const { readings, costMs, gapMs } = reactionStats;
      if (!readings) return;
      reactions = [
        `Faces every ${Math.round(gapMs)} ms, ${Math.round(costMs)} ms each`,
        ...(['p1', 'p2'] as const).map((player) => {
          const { faceSeen, above, now, lastCaught } = readings[player];
          const scores = Object.entries(above ?? {}).map(([k, v]) => `${k} ${v.toFixed(2)}`);
          const seen = faceSeen ? scores.join(' · ') : 'no face';
          return `${player.toUpperCase()}: ${seen} | now ${now ?? '-'} | caught ${lastCaught ?? '-'}`;
        })
      ];
    }, 200);
    return () => clearInterval(timer);
  });

  // Screen updates and hand checks per second, for judging a real tablet.
  $effect(() => {
    let raf = 0;
    let updates = 0;
    let since = performance.now();
    let before = { ...trackingStats };
    const count = () => {
      raf = requestAnimationFrame(count);
      updates++;
      const now = performance.now();
      if (now - since < 1000) return;
      const perSecond = (n: number) => Math.round((n * 1000) / (now - since));
      const checks = trackingStats.checks - before.checks;
      const eachMs = checks ? Math.round((trackingStats.totalMs - before.totalMs) / checks) : 0;
      speed = `Screen ${perSecond(updates)}/s · Hands ${perSecond(checks)}/s, ${eachMs} ms each · Tracking: ${trackingStats.where}`;
      updates = 0;
      since = now;
      before = { ...trackingStats };
    };
    raf = requestAnimationFrame(count);
    return () => cancelAnimationFrame(raf);
  });

  function finish(winner: Winner) {
    dev.frozen = false;
    game.state = finishSolve(game.state, winner);
  }

  const base = 'min-h-11 rounded-lg px-3 font-sans text-sm font-medium disabled:opacity-40';
  const plain = `${base} bg-white/15 text-white`;
  const active = `${base} bg-white text-black`;
</script>

{#snippet step(id: SceneId | null, label: string)}
  <button class={plain} disabled={!camera.stream || !id} onclick={() => id && onjump(id)}
    >{label}</button
  >
{/snippet}

<!-- Buttons don't take focus when pressed, or the title screen's Space key
     would press them again. -->
<div
  class="fixed bottom-2 z-[70] flex flex-col items-center gap-2 rounded-2xl p-2 {open
    ? 'left-1/2 w-max max-w-[calc(100%-1rem)] -translate-x-1/2 bg-black/85'
    : 'right-2 bg-black/60'}"
  role="toolbar"
  tabindex="-1"
  aria-label="Dev panel"
  onmousedown={(e) => e.preventDefault()}
>
  {#if open}
    <p class="font-sans text-xs text-white/80 tabular-nums">{speed}</p>
    {#each reactions as line, i (i)}
      <p class="font-sans text-xs text-white/80 tabular-nums">{line}</p>
    {/each}
    <div class="flex flex-wrap justify-center gap-1.5">
      {#each SCENES as scene (scene.id)}
        <button
          class={scene.id === current ? active : plain}
          aria-current={scene.id === current ? 'step' : undefined}
          disabled={!camera.stream}
          onclick={() => onjump(scene.id)}>{scene.label}</button
        >
      {/each}
    </div>
  {/if}
  <div class="flex flex-wrap justify-center gap-1.5">
    {@render step(previous, '‹ Back')}
    {@render step(next, 'Next ›')}
    {#if open}
      <button
        class={dev.autoplay ? active : plain}
        aria-pressed={dev.autoplay}
        onclick={() => (dev.autoplay = !dev.autoplay)}>Auto-play</button
      >
      <button
        class={dev.frozen ? active : plain}
        aria-pressed={dev.frozen}
        disabled={!isHandsPhase(game.state.phase)}
        onclick={() => (dev.frozen = !dev.frozen)}>Freeze</button
      >
      {#if game.state.phase === 'solve'}
        <button class={plain} onclick={() => finish('p1')}>P1 wins</button>
        <button class={plain} onclick={() => finish('p2')}>P2 wins</button>
        <button class={plain} onclick={() => finish('draw')}>Time's up, draw</button>
      {/if}
    {/if}
    <button class={plain} aria-expanded={open} onclick={() => (open = !open)}
      >{open ? 'Hide' : 'More'}</button
    >
  </div>
</div>

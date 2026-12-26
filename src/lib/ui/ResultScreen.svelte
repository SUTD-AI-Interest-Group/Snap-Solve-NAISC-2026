<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { game, leaderboard, refreshLeaderboard } from '$lib/store.svelte';
  import { Button } from '$lib/components/ui/button';
  import { tick as gameTick } from '$lib/game/tick';
  import { EMPTY_GESTURES } from '$lib/game/state';
  import { dev } from '$lib/dev/dev.svelte';
  import { recordWin } from '$lib/db/leaderboard';
  import { resetPipeline } from '$lib/highlights/pipeline.svelte';
  import HighlightReel from './HighlightReel.svelte';
  import ShareCard from './ShareCard.svelte';

  const PIECES = 9;

  let r = $derived(game.state.phase === 'result' ? game.state : null);

  function rematch() {
    game.state = gameTick(game.state, { type: 'rematch' }, EMPTY_GESTURES).state;
  }
  function newPlayers() {
    game.state = gameTick(game.state, { type: 'newPlayers' }, EMPTY_GESTURES).state;
  }

  const ending = $derived.by(() => {
    if (!r) return { title: '', detail: '', colour: 'var(--color-accent-yellow)' };
    const { p1, p2, winner } = r;
    if (winner === 'draw')
      return {
        title: "It's a draw!",
        detail: `Time's up. You both placed ${p1.board.correctCount} of ${PIECES} pieces.`,
        colour: 'var(--color-accent-yellow)'
      };
    const [won, lost] = winner === 'p1' ? [p1, p2] : [p2, p1];
    const score = `${lost.name} placed ${lost.board.correctCount} of ${PIECES} pieces.`;
    return {
      title: `${won.name} wins!`,
      detail:
        won.board.correctCount === PIECES
          ? `Solved in ${(r.durationMs / 1000).toFixed(2)}s. ${score}`
          : `Time's up. ${won.name} placed ${won.board.correctCount}, ${score}`,
      colour: winner === 'p1' ? 'var(--color-p1)' : 'var(--color-p2)'
    };
  });

  /** The clips play first, then the final screen appears. */
  let reelDone = $state(false);
  let highlightRank = $state<number | null>(null);

  // Saved right away, so quitting during the clips doesn't lose the score.
  onMount(saveScore);
  onDestroy(resetPipeline);

  $effect(() => {
    if (dev.final) showFinal();
  });

  async function saveScore() {
    try {
      if (!dev.enabled && r && r.winner !== 'draw' && r.durationMs > 0) {
        const winnerName = r.winner === 'p1' ? r.p1.name : r.p2.name;
        const { improved, rank } = await recordWin(winnerName, r.durationMs);
        highlightRank = improved ? rank : null;
      }
    } catch (e) {
      console.error('Failed to save score', e);
    }
    await refreshLeaderboard();
  }

  function showFinal() {
    reelDone = true;
    dev.final = true;
  }
</script>

{#if !reelDone}
  <HighlightReel winnerLabel={ending.title} colour={ending.colour} onfinish={showFinal} />
{:else}
  <!-- Hallmark · genre: playful · macrostructure: Split Studio · theme: project tokens (src/app.css) · pre-emit critique: P4 H5 E4 S4 R5 V4 -->
  <section
    class="final splash-bg absolute inset-0 z-40 grid overflow-x-hidden overflow-y-auto landscape:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
  >
    <div
      class="flex flex-col justify-center gap-[clamp(0.75rem,3dvh,2.5rem)] px-8 pt-24 pb-10 md:px-14 landscape:pt-20 landscape:pb-[clamp(1.25rem,5dvh,5rem)]"
    >
      <header class="reveal">
        <h2
          class="font-display title min-w-0 leading-none [overflow-wrap:anywhere]"
          class:long={ending.title.length > 13}
        >
          {ending.title}
        </h2>
        <p class="detail mt-3 font-medium text-balance">{ending.detail}</p>
      </header>

      <div class="reveal max-w-2xl" style="--i: 1">
        <h3 class="font-display text-2xl">Top times</h3>
        <ol class="mt-2">
          {#each leaderboard.scores as score, i (score.name)}
            <li class="row flex items-baseline gap-4 px-3" class:new={i + 1 === highlightRank}>
              <span class="w-5 tabular-nums">{i + 1}</span>
              <span class="min-w-0 flex-1 truncate font-medium">{score.name}</span>
              <span class="font-semibold tabular-nums">{(score.bestTimeMs / 1000).toFixed(2)}s</span
              >
            </li>
          {:else}
            <li class="row px-3">No times yet. Solve one to get on the board.</li>
          {/each}
        </ol>
      </div>

      <div class="reveal flex flex-wrap gap-4" style="--i: 2">
        <Button size="lg" class="text-[var(--color-ink)]" onclick={rematch}>Rematch</Button>
        <Button
          size="lg"
          variant="outline"
          class="border-[var(--color-ink)]/40 text-[var(--color-ink)] shadow-none hover:bg-[var(--color-ink)]/5 hover:shadow-none active:shadow-none"
          onclick={newPlayers}>New players</Button
        >
      </div>
    </div>

    <div
      class="panel flex items-center justify-center px-8 py-10"
      style="background: {ending.colour};"
    >
      <ShareCard />
    </div>
  </section>
{/if}

<style>
  /* Sized by height as well as width, so short laptop windows fit without scrolling. */
  .title {
    font-size: clamp(3rem, min(7.5vw, 14dvh), 9rem);
  }
  /* Keeps a full-length nickname on one line. */
  .title.long {
    font-size: clamp(2.5rem, min(4.5vw, 14dvh), 6rem);
  }
  .detail,
  .row {
    font-size: clamp(1.125rem, 2.9dvh, 1.75rem);
  }
  .row {
    padding-block: clamp(0.25rem, 1dvh, 0.75rem);
    border-top: 2px solid color-mix(in oklab, var(--color-ink) 12%, transparent);
  }
  .row.new {
    border-radius: 0.75rem;
    border-color: transparent;
    background: var(--color-accent-yellow);
  }
  .row.new + .row {
    border-color: transparent;
  }
  .reveal {
    animation: reveal 420ms cubic-bezier(0.16, 1, 0.3, 1) calc(var(--i, 0) * 70ms) backwards;
  }
  .panel {
    animation: panel 520ms cubic-bezier(0.16, 1, 0.3, 1) backwards;
  }
  @keyframes reveal {
    from {
      opacity: 0;
      transform: translateY(16px);
    }
  }
  @keyframes panel {
    from {
      transform: translateX(100%);
    }
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .reveal,
    .panel {
      animation: appear 150ms linear;
    }
  }
</style>

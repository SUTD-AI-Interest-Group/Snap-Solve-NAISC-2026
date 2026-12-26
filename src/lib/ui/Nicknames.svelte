<script lang="ts">
  import { game, camera } from '$lib/store.svelte';
  import { tick as gameTick } from '$lib/game/tick';
  import { EMPTY_GESTURES } from '$lib/game/state';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';

  let p1 = $state('');
  let p2 = $state('');

  // Fall back to a readable label when the browser hasn't supplied one.
  function cameraLabel(d: MediaDeviceInfo, i: number): string {
    return d.label || `Camera ${i + 1}`;
  }

  const canSubmit = $derived(
    p1.trim().length > 0 && p1.length <= 12 && p2.trim().length > 0 && p2.length <= 12
  );

  function submit() {
    if (!canSubmit) return;
    game.state = gameTick(
      game.state,
      { type: 'nicknamesSubmitted', p1Name: p1.trim(), p2Name: p2.trim() },
      EMPTY_GESTURES
    );
  }

  // The on-screen keyboard covers the lower half of a tablet, so while someone
  // is typing the form moves up to stay clear of it.
  let typing = $state(false);

  function onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    if (canSubmit) return submit();
    const next = document.getElementById(p1.trim() ? 'p2' : 'p1');
    if (next !== e.currentTarget) next?.focus();
  }
</script>

<section
  class="splash-bg relative z-10 flex h-dvh flex-col items-center gap-12 overflow-x-hidden overflow-y-auto py-6 {typing
    ? 'justify-center-safe pointer-coarse:justify-start pointer-coarse:gap-5'
    : 'justify-center-safe'}"
>
  <!-- Decorative illustration — bottom-right corner accent -->
  <img
    src="/illustrations/capture-moment.svg"
    alt=""
    aria-hidden="true"
    class="pointer-events-none absolute right-4 bottom-0 h-48 w-auto opacity-25 select-none md:h-56"
    draggable="false"
  />

  <h2
    class="font-display text-center text-6xl tracking-tight md:text-7xl"
    style="color: var(--color-ink);"
  >
    Who's playing?
  </h2>
  <div class="grid w-full max-w-3xl grid-cols-2 gap-12 px-6">
    <div class="flex flex-col gap-3">
      <label
        for="p1"
        class="font-display text-3xl tracking-wide md:text-4xl"
        style="color: var(--color-p1)">Player 1</label
      >
      <Input
        id="p1"
        bind:value={p1}
        maxlength={12}
        placeholder="Nickname"
        class="h-16 border-[var(--color-p1)]/50 py-6 font-sans text-2xl focus:border-[var(--color-p1)] focus:ring-[var(--color-p1)]/25"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="words"
        spellcheck={false}
        enterkeyhint={canSubmit ? 'go' : 'next'}
        onfocus={() => (typing = true)}
        onblur={() => (typing = false)}
        onkeydown={onKeydown}
      />
    </div>
    <div class="flex flex-col gap-3">
      <label
        for="p2"
        class="font-display text-3xl tracking-wide md:text-4xl"
        style="color: var(--color-p2)">Player 2</label
      >
      <Input
        id="p2"
        bind:value={p2}
        maxlength={12}
        placeholder="Nickname"
        class="h-16 border-[var(--color-p2)]/50 py-6 font-sans text-2xl focus:border-[var(--color-p2)] focus:ring-[var(--color-p2)]/25"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="words"
        spellcheck={false}
        enterkeyhint={canSubmit ? 'go' : 'next'}
        onfocus={() => (typing = true)}
        onblur={() => (typing = false)}
        onkeydown={onKeydown}
      />
    </div>
  </div>
  <!-- Keep focus in the field on press: losing it would close the keyboard and
       move this button out from under the finger before the tap lands. -->
  <Button
    size="lg"
    class="shrink-0"
    disabled={!canSubmit}
    onmousedown={(e) => e.preventDefault()}
    onclick={submit}>Let's go!</Button
  >

  {#if camera.list.length > 1}
    <div class="flex flex-col items-center gap-2">
      <label
        for="camera-select"
        class="font-sans text-sm tracking-wide opacity-60"
        style="color: var(--color-ink);">Camera</label
      >
      <select
        id="camera-select"
        bind:value={camera.selectedId}
        class="max-w-xs rounded-xl border-2 bg-transparent px-4 py-2 font-sans text-base"
        style="border-color: var(--color-ink); color: var(--color-ink);"
      >
        {#each camera.list as device, i (device.deviceId)}
          <option value={device.deviceId}>{cameraLabel(device, i)}</option>
        {/each}
      </select>
    </div>
  {/if}
</section>

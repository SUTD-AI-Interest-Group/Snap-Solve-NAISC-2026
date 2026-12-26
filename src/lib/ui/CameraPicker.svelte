<script lang="ts">
  import { camera } from '$lib/store.svelte';
  import { cameraLabel } from '$lib/vision/webcam';
  import { Button } from '$lib/components/ui/button';

  let dialog: HTMLDialogElement | undefined = $state();
  let open = $state(false);
  // Camera in use when the dialog opened, so Cancel can put it back.
  let originalId: string | null = null;

  const selectedIndex = $derived(camera.list.findIndex((d) => d.deviceId === camera.selectedId));
  const selectedLabel = $derived(
    selectedIndex >= 0 ? cameraLabel(camera.list[selectedIndex], selectedIndex) : 'Choose a camera'
  );
  // App.svelte re-opens the webcam when selectedId changes; until it has, the
  // stream on show (if any) still belongs to the previous camera.
  const ready = $derived(!!camera.stream && camera.selectedId === camera.activeId);

  function openDialog() {
    originalId = camera.selectedId;
    camera.error = null;
    open = true;
    dialog?.showModal();
  }

  function cancel() {
    if (camera.selectedId !== originalId) camera.selectedId = originalId;
    dialog?.close();
  }

  // The viewfinder shares the game's own stream: tablets generally can't keep
  // two cameras open at once.
  function showStream(video: HTMLVideoElement, stream: MediaStream | null) {
    const attach = (s: MediaStream | null) => {
      video.srcObject = s;
      // play() rejects if the stream is swapped again before it starts.
      if (s) video.play().catch(() => {});
    };
    attach(stream);
    return { update: attach, destroy: () => attach(null) };
  }
</script>

<div class="flex flex-col items-center gap-2">
  <span
    id="camera-picker-label"
    class="font-sans text-sm tracking-wide opacity-60"
    style="color: var(--color-ink);">Camera</span
  >
  <button
    id="camera-picker"
    type="button"
    aria-haspopup="dialog"
    aria-labelledby="camera-picker-label camera-picker"
    onclick={openDialog}
    class="flex min-h-12 max-w-xs items-center gap-3 rounded-xl border-2 px-4 py-2 font-sans text-base"
    style="border-color: var(--color-ink); color: var(--color-ink);"
  >
    <span class="truncate">{selectedLabel}</span>
    <span aria-hidden="true">▾</span>
  </button>
</div>

<dialog
  bind:this={dialog}
  aria-labelledby="camera-dialog-title"
  oncancel={(e) => {
    e.preventDefault();
    cancel();
  }}
  onclose={() => (open = false)}
  class="m-auto max-h-[95dvh] w-[min(92vw,40rem)] overflow-y-auto rounded-2xl border-2 p-6 backdrop:bg-black/70"
  style="background: var(--color-bg); border-color: var(--color-ink); color: var(--color-ink);"
>
  {#if open}
    <div class="flex flex-col gap-4">
      <h3 id="camera-dialog-title" class="font-display text-3xl tracking-tight">
        Choose your camera
      </h3>

      <div
        class="relative mx-auto aspect-video w-full max-w-[80dvh] overflow-hidden rounded-xl bg-black"
      >
        <!-- Mirrored to match how the game shows the camera. -->
        <video
          use:showStream={camera.stream}
          muted
          playsinline
          autoplay
          aria-label="Camera preview"
          class="h-full w-full -scale-x-100 object-contain"
          class:opacity-0={!ready}
        ></video>
        {#if !ready}
          <p
            class="absolute inset-0 flex items-center justify-center font-sans text-lg text-white"
            role="status"
          >
            Starting camera…
          </p>
        {/if}
      </div>

      <label class="flex flex-col gap-2 font-sans text-sm tracking-wide">
        Camera
        <select
          bind:value={camera.selectedId}
          onchange={() => (camera.error = null)}
          class="min-h-12 w-full rounded-xl border-2 bg-transparent px-4 py-2 text-base"
          style="border-color: var(--color-ink);"
        >
          {#each camera.list as device, i (device.deviceId)}
            <option value={device.deviceId}>{cameraLabel(device, i)}</option>
          {/each}
        </select>
      </label>

      {#if camera.error}
        <p class="font-sans text-base font-medium" role="alert">{camera.error}</p>
      {/if}

      <div class="flex flex-wrap justify-end gap-3">
        <Button
          variant="outline"
          class="h-12 border-[var(--color-ink)]/40 text-[var(--color-ink)] hover:bg-[var(--color-ink)]/10"
          onclick={cancel}>Cancel</Button
        >
        <Button class="h-12" disabled={!ready} onclick={() => dialog?.close()}
          >Use this camera</Button
        >
      </div>
    </div>
  {/if}
</dialog>

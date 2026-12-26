<script lang="ts">
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
  // A clip whose upload failed has a link but no file; leave its card out.
  let missing = $state<Record<string, boolean>>({});

  const result = $derived(
    data.winner === 'draw'
      ? "It's a draw!"
      : `${data.winner === 'p1' ? data.p1Name : data.p2Name} won in ${(data.durationMs / 1000).toFixed(1)}s`
  );

  // Images can fail before the page's script has attached `onerror`.
  function watchImage(img: HTMLImageElement, src: string) {
    if (img.complete && img.naturalWidth === 0) missing[src] = true;
  }
</script>

<svelte:head>
  <title>{data.p1Name} vs {data.p2Name} | Snap & Solve</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<main
  class="fixed inset-0 overflow-y-auto px-5 py-10"
  style="background: var(--color-bg); color: var(--color-ink);"
>
  <div class="mx-auto flex max-w-md flex-col gap-8">
    <header class="text-center">
      <p class="font-display text-xl" style="color: var(--color-primary);">Snap & Solve</p>
      <h1 class="font-display mt-2 text-4xl break-words">{data.p1Name} vs {data.p2Name}</h1>
      <p class="mt-2 text-lg">{result}</p>
    </header>

    {#each data.clips as clip (clip.src)}
      {#if !missing[clip.src]}
        <figure class="overflow-hidden rounded-2xl bg-white shadow-md">
          <img
            src={clip.src}
            alt={clip.caption}
            class="w-full"
            use:watchImage={clip.src}
            onerror={() => (missing[clip.src] = true)}
          />
          <figcaption class="flex items-center justify-between gap-4 p-4">
            <span class="text-lg font-medium">{clip.caption}</span>
            <a
              href={clip.download}
              class="font-display flex min-h-11 items-center rounded-xl px-5"
              style="background: var(--color-ink); color: var(--color-bg);">Save</a
            >
          </figcaption>
        </figure>
      {/if}
    {/each}

    <p class="text-center text-sm opacity-70">
      Save your clips now. They're deleted once 10 newer games have been played.
    </p>
  </div>
</main>

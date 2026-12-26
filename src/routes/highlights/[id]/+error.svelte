<script lang="ts">
  import { page } from '$app/state';
</script>

<main
  class="fixed inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center"
  style="background: var(--color-bg); color: var(--color-ink);"
>
  <h1 class="font-display text-4xl">
    {page.status === 404 ? 'These clips are gone' : "Clips can't be loaded right now"}
  </h1>
  <p class="max-w-sm text-lg">
    {page.status === 404
      ? 'Clips are deleted once 10 newer games have been played.'
      : 'Please try again in a few minutes.'}
  </p>
</main>

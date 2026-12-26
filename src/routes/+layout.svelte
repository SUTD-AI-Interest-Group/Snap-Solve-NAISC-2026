<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import '../fonts.css';
  import '../app.css';
  import { registerServiceWorker } from '$lib/pwa';

  let { children } = $props();

  onMount(() => {
    // People open a highlight reel once, on their phone; don't install the game there.
    if (!page.url.pathname.startsWith('/highlights/')) registerServiceWorker();
  });
</script>

{@render children()}

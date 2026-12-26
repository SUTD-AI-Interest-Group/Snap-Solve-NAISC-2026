<script lang="ts">
  import { onMount } from 'svelte';
  import '../fonts.css';
  import '../app.css';
  import { registerServiceWorker } from '$lib/pwa';

  let { children } = $props();

  onMount(registerServiceWorker);
</script>

{@render children()}

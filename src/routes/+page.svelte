<script lang="ts">
  import App from '$lib/ui/App.svelte';
  import PhoneSplash from '$lib/ui/PhoneSplash.svelte';
  import { phone } from '$lib/device';
</script>

<!-- App asks for the camera as soon as it mounts, so phones must never mount it. -->
{#if phone.current}
  <PhoneSplash />
{:else}
  <div class="game"><App /></div>
{/if}

<style>
  /* The server can't tell what device it's rendering for and always sends the
     game. Hide it on phones so it doesn't flash up before the script runs. */
  @media (pointer: coarse) and (max-device-width: 599px),
    (pointer: coarse) and (max-device-height: 599px) {
    .game {
      display: none;
    }
    :global(body) {
      background: var(--color-bg);
    }
  }
</style>

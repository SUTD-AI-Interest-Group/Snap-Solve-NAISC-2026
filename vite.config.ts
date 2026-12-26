import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [tailwindcss(), sveltekit()],
  // Workers are inlined as one script, so their dynamic imports must be too.
  worker: { rollupOptions: { output: { inlineDynamicImports: true } } },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node'
  }
});

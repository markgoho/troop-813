import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

// The troop website: a plain static site. Every page is built ahead of time
// into ./build as ordinary HTML files.
export default defineConfig({
  plugins: [
    sveltekit({
      compilerOptions: { runes: true },
      adapter: adapter(),
    }),
  ],
  server: { port: 5813 },
});

// ESLint for the troop website: js + typescript-eslint + svelte.
import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import ts from "typescript-eslint";

export default ts.config(
  { ignores: [".svelte-kit/", "build/"] },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { parser: ts.parser, extraFileExtensions: [".svelte"] },
    },
    // Plain <a href="/about"> links are fine on this static site.
    rules: { "svelte/no-navigation-without-resolve": "off" },
  },
);

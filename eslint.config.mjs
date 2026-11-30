import js from "@eslint/js";
import globals from "globals";
import { defineConfig } from "eslint/config";

export default defineConfig([
  { files: ["**/*.{js,mjs,cjs}"], plugins: { js }, extends: ["js/recommended"], languageOptions: { globals: globals.node } },
  // Warn when a function gets too many branches, so it stays easy to read and test.
  { files: ["src/**/*.js"], rules: { complexity: ["warn", 10] } },
  // Tests run under mocha, which provides describe, it, beforeEach, ...
  { files: ["tests/**/*.js"], languageOptions: { globals: globals.mocha } },
]);

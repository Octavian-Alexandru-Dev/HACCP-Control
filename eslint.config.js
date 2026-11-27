// Minimal ESLint setup, same shape as the digital-menu project (see its
// CLAUDE.md): curated by hand instead of pulling in eslint-plugin-react-hooks'
// "recommended" preset, which bundles React Compiler-oriented rules this
// codebase isn't written against.
import js from "@eslint/js";
import globals from "globals";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";

export default [
  js.configs.recommended,
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react, "react-hooks": reactHooks },
    rules: {
      ...react.configs.flat.recommended.rules,
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "react/prop-types": "off",
      "react/no-unescaped-entities": "off",
      "no-unused-vars": ["warn", {
        argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_",
      }],
    },
    settings: { react: { version: "detect" } },
  },
  {
    files: ["scripts/**/*.js", "tests/**/*.js", "bot/**/*.js", "playwright.config.js", "vite.config.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: globals.node },
  },
  {
    files: ["public/sw.js"],
    languageOptions: { ecmaVersion: 2022, sourceType: "script", globals: globals.serviceworker },
  },
  {
    ignores: ["dist/**", "dist-prodlike/**", "node_modules/**", "seed-data/**"],
  },
];

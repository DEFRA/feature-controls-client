import neostandard, { resolveIgnoresFromGitignore } from "neostandard";
import eslintConfigPrettier from "eslint-config-prettier/flat";

export default [
  {
    ignores: [...resolveIgnoresFromGitignore()],
  },
  ...neostandard({
    env: ["node", "vitest"],
    noJsx: true,
    noStyle: true,
  }),
  {
    files: ["**/*.test.js"],
    languageOptions: {
      globals: {
        // Provided by vitest-fetch-mock in .vite/setup-files.js
        fetchMock: "readonly",
      },
    },
  },
  eslintConfigPrettier,
];

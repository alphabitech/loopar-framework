import prettier from "eslint-config-prettier";
import tsParser from "@typescript-eslint/parser";

export default [
  {
    ignores: ["dist/**", ".cache/**", "public/**", "**/node_modules/**", "**/*.esm.js"],
  },
  prettier,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: { parser: tsParser },
  },
];

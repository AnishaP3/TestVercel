/** @type {import("prettier").Config} */
// Matches the formatting the codebase already uses (long single-line JSX props, double quotes, trailing commas).
export default {
  printWidth: 200,
  tabWidth: 2,
  semi: true,
  singleQuote: false,
  trailingComma: "all",
  bracketSpacing: true,
  arrowParens: "always",
  endOfLine: "lf",
};

// Flat-config fragment shared by workspace packages that lint with ESLint (apps/web extends next/* on top of it).
export default [
  {
    ignores: ["**/dist/**", "**/.next/**", "**/node_modules/**", "**/coverage/**", "**/playwright-report/**", "**/test-results/**"],
  },
  {
    rules: {
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "prefer-const": "error",
      eqeqeq: ["error", "smart"],
    },
  },
];

# @smart-cricket/config

Shared tooling presets:

- `tsconfig/base.json` — strict TypeScript defaults. The root `tsconfig.base.json` extends it so every package
  keeps using `"extends": "../../tsconfig.base.json"`.
- `prettier.config.mjs` — formatting used across the repo (`printWidth: 200`). Point your editor at it or run
  `npx prettier --config packages/config/prettier.config.mjs --write <files>`.
- `eslint.base.mjs` — flat-config fragment with the rules shared by every package; `apps/web` layers the Next.js
  presets on top.

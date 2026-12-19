import { defineConfig } from 'tsdown'

// Host entry: ESM plugin for Node. `@deepseek-ai/*` imports are type-only and
// erased; zod is bundled so the installed dist has no runtime dependencies.
export default defineConfig([
  {
    entry: { index: 'src/host/index.ts' },
    outDir: 'dist',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    dts: false,
    clean: true,
    minify: false,
    fixedExtension: false,
    deps: {
      alwaysBundle: ['zod'],
      neverBundle: [/^@deepseek-ai\//, /^node:/],
      onlyBundle: ['zod'],
    },
  },
  {
    // Browser entry wrapped in the DSH module-loader registration envelope.
    entry: { client: 'src/client/index.ts' },
    outDir: 'dist',
    format: ['cjs'],
    platform: 'browser',
    target: 'es2024',
    dts: false,
    clean: false,
    minify: false,
    fixedExtension: false,
    deps: { neverBundle: ['react', 'react-dom', 'react/jsx-runtime', /^@deepseek-ai\//] },
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: "@moving-hawk/dsh-ai-usage", factory: (require) => {`,
      intro: 'var module = { exports: {} }; var exports = module.exports;',
      footer: 'return module.exports; } });',
    },
  },
])

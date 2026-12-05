import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

// Forge serves Custom UI from a sub-path, so assets must use relative URLs.
//
// `npm run mock` runs the UI locally, outside Jira: the Forge bridge is replaced by
// dev/mock-bridge.js, which answers resolver calls with the real scoring engine run over
// a made-up organisation (dev/fixture.js). Forge server modules are stubbed out.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: './',
  resolve:
    mode === 'mock'
      ? {
          alias: {
            '@forge/bridge': here('./dev/mock-bridge.js'),
            '@forge/api': here('./dev/stub-forge.js'),
            '@forge/kvs': here('./dev/stub-forge.js'),
          },
        }
      : {},
  server: { port: 5173, strictPort: true, fs: { allow: [here('../..')] } },
  build: { outDir: 'build', emptyOutDir: true, sourcemap: false },
}));

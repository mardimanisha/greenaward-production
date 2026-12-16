import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  format: 'esm',
  target: 'node22',
  platform: 'node',
  sourcemap: true,
  clean: true,
  // The shared packages are TypeScript source, so they are bundled into the API.
  noExternal: [/^@gaf\//],
});

import { defineConfig } from 'tsdown';

// oxlint-disable-next-line import/no-default-export
export default defineConfig({
  copy: ['config', 'templates'],
  entry: 'src/app.ts',
  format: 'cjs',
  minify: true,
  outDir: 'dist/',
  platform: 'node',
  sourcemap: true,
});

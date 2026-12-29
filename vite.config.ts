import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'mech-precache',
      apply: 'build',
      enforce: 'post',
      writeBundle(options, bundle) {
        const dir = options.dir!;
        const swPath = join(dir, 'sw.js');
        const template = readFileSync(swPath, 'utf8');
        const problemsDir = join(dir, 'problems');
        const problemFiles = existsSync(problemsDir)
          ? readdirSync(problemsDir)
              .filter((name) => /\.(png|jpe?g|webp|svg)$/i.test(name))
              .sort()
              .map((name) => `problems/${name}`)
          : [];
        const files = [
          'index.html', 'manifest.json', 'icon-192.svg', 'icon-512.svg',
          ...Object.keys(bundle).filter((name) => name.startsWith('assets/')).sort(),
          ...problemFiles,
        ];
        const revision = createHash('sha256').update(template);
        for (const file of files) revision.update(file).update(readFileSync(join(dir, file)));
        const worker = template
          .replace('__BUILD_ID__', revision.digest('hex').slice(0, 20))
          .replace('/*__PRECACHE__*/ []', JSON.stringify(['./', ...files]));
        writeFileSync(swPath, worker);
      },
    },
  ],
  server: {
    host: true,
    port: 5173,
    strictPort: false,
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: 4173,
    allowedHosts: true,
  },
});

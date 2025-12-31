import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import * as esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const outfile = path.join(distDir, 'bundle.cjs');

async function ensureDist() {
  await fs.mkdir(distDir, { recursive: true });
}

async function buildBundle() {
  console.log('\n' + '='.repeat(60));
  console.log('Bundling application with esbuild');
  console.log('='.repeat(60));

  await ensureDist();

  try {
    await esbuild.build({
      entryPoints: [path.join(rootDir, 'index.js')],
      platform: 'node',
      bundle: true,
      format: 'cjs',
      target: 'node20',
      outfile,
      banner: {
        js: '#!/usr/bin/env node',
      },
      minify: false,
      sourcemap: false,
      external: [
        'puppeteer',
        'puppeteer-core',
      ],
      logLevel: 'info',
    });

    console.log('\n✓ Bundle created at dist/bundle.cjs');
  } catch (error) {
    console.error('\n✗ Bundle failed:', error);
    process.exit(1);
  }

  console.log('='.repeat(60) + '\n');
}

buildBundle();


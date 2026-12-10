import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const rootEnv = resolve(import.meta.dirname, '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const fontSource = resolve(import.meta.dirname, '../../assets/fonts');
const fontTarget = resolve(import.meta.dirname, 'public/card-fonts');
if (existsSync(fontSource)) {
  mkdirSync(fontTarget, { recursive: true });
  for (const file of readdirSync(fontSource)) {
    if (file.endsWith('.ttf')) copyFileSync(resolve(fontSource, file), resolve(fontTarget, file));
  }
}

const config: NextConfig = {
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  outputFileTracingRoot: resolve(import.meta.dirname, '../..'),
  serverExternalPackages: ['postgres'],
  poweredByHeader: false,
  agentRules: false,
};

export default config;

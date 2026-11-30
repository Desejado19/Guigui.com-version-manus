#!/usr/bin/env node
/**
 * Build de produção do Guigui.com.
 *
 * Antes de correr o build, `stageEsbuildBinary` copia o esbuild.exe para um
 * caminho curto no Windows (o caminho do projeto excede o limite do `spawn`) e
 * devolve o env com `ESBUILD_BINARY_PATH`.
 *
 * Etapas (as mesmas do antigo `npm run build`):
 *   1. vite build
 *   2. esbuild server.ts -> dist/server.mjs
 *   3. esbuild .../runPlatformEntrypoint.ts -> dist/platform-preflight.mjs
 *   4. node scripts/check-no-dev-exposure.mjs
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageEsbuildBinary } from './lib/esbuild-binary.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const log = (message) => console.log(`[build] ${message}`);

const { binaryPath, env, cleanup } = stageEsbuildBinary(root, { log });

// CLI do esbuild, por ordem de preferência:
//   1. cópia em caminho curto preparada pelo `stageEsbuildBinary` (Windows);
//   2. pacote nativo `@esbuild/<plataforma>-<arch>`;
//   3. `node_modules/esbuild/bin/esbuild` (instalações pnpm, onde o pacote
//      nativo opcional pode não estar instalado ao lado do projeto).
// O fallback 3 pode ser um shim JavaScript (Windows) ou o binário nativo
// (Linux/macOS, onde o install do esbuild substitui o shim pelo binário):
// o shebang diz qual dos dois, senão `node <binário ELF>` rebenta com
// "SyntaxError: Invalid or unexpected token".
const resolveEsbuildCli = () => {
  if (binaryPath) return { command: binaryPath, viaNode: false };

  const platformBinary = path.join(
    root,
    'node_modules',
    `@esbuild/${process.platform}-${process.arch}`,
    'bin',
    process.platform === 'win32' ? 'esbuild.exe' : 'esbuild',
  );
  if (existsSync(platformBinary)) return { command: platformBinary, viaNode: false };

  const fallback = path.join(root, 'node_modules', 'esbuild', 'bin', 'esbuild');
  if (!existsSync(fallback)) return null;
  const header = readFileSync(fallback).subarray(0, 2).toString('utf8');
  return { command: fallback, viaNode: header === '#!' };
};

const esbuild = resolveEsbuildCli();
if (!esbuild) {
  cleanup();
  console.error('[build] binário do esbuild não encontrado em node_modules.');
  process.exit(1);
}
if (!esbuild.viaNode && process.platform !== 'win32') {
  // O binário vem de um pacote npm: garante o bit de execução antes do spawn.
  try {
    chmodSync(esbuild.command, 0o755);
  } catch {
    // Sem permissão para alterar o modo: o spawn abaixo reporta se falhar.
  }
}

// Cada passo corre com `node` (scripts JS) ou directamente (binários).
const steps = [
  ['vite build', path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), ['build'], true],
  ['dist/server.mjs', esbuild.command, ['server.ts', '--bundle', '--platform=node', '--format=esm', '--packages=external', '--outfile=dist/server.mjs'], esbuild.viaNode],
  [
    'dist/platform-preflight.mjs',
    esbuild.command,
    [
      'server/modules/platform-foundation/hosting/runPlatformEntrypoint.ts',
      '--bundle',
      '--platform=node',
      '--format=esm',
      '--packages=external',
      '--outfile=dist/platform-preflight.mjs',
    ],
    esbuild.viaNode,
  ],
  ['check-no-dev-exposure', path.join(root, 'scripts', 'check-no-dev-exposure.mjs'), [], true],
];

for (const [label, command, args, viaNode] of steps) {
  log(label);
  const [executable, argv] = viaNode ? [process.execPath, [command, ...args]] : [command, args];
  const result = spawnSync(executable, argv, { cwd: root, env, stdio: 'inherit' });
  if (result.error || result.status !== 0) {
    cleanup();
    console.error(`[build] falhou em ${label}: ${result.error?.message ?? `código ${result.status}`}`);
    process.exit(result.status || 1);
  }
}

// Estampilha do build: o commit que este `dist/` representa. Serve para
// `/api/version` e para `npm run verify:deploy` provarem, sem acesso ao painel
// da plataforma, se o deploy publicado corresponde ao código esperado.
const gitCommit = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
const commit = (
  process.env.RENDER_GIT_COMMIT
  || process.env.VERCEL_GIT_COMMIT_SHA
  || process.env.GIT_COMMIT
  || (gitCommit.status === 0 ? gitCommit.stdout.trim() : '')
  || 'unknown'
).trim();
const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
writeFileSync(
  path.join(root, 'dist', 'build-info.json'),
  `${JSON.stringify({ version: packageJson.version, commit, builtAt: new Date().toISOString() }, null, 2)}\n`,
);
log(`build-info.json escrito (commit ${commit.slice(0, 7)})`);

cleanup();
log('build concluído');

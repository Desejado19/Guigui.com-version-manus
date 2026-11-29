#!/usr/bin/env node
/**
 * Verificação de deploy: confirma que um servidor público (build de produção)
 * não expõe fontes, sourcemaps, endpoints do Vite/HMR nem detalhes internos
 * de saúde, e que a versão publicada corresponde ao commit esperado.
 * Uso: BASE_URL=https://exemplo.com EXPECTED_COMMIT=$(git rev-parse HEAD) node scripts/verify-production-surface.mjs
 */
const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const expectedCommit = (process.env.EXPECTED_COMMIT || '').trim().toLowerCase();
const forbiddenPaths = ['/server.ts', '/src/main.tsx', '/@vite/client', '/@fs/etc/passwd', '/assets/inexistente.js.map'];
const failures = [];

for (const path of forbiddenPaths) {
  try {
    const response = await fetch(`${baseUrl}${path}`, { redirect: 'manual' });
    if (response.status !== 404) {
      const type = response.headers.get('content-type') || 'desconhecido';
      failures.push(`${path} respondeu ${response.status} (${type}); esperado 404`);
    }
  } catch (error) {
    failures.push(`${path} não pôde ser verificado: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// `/api/health` expõe de propósito `database.configured` (o cliente usa-o para
// escolher a fonte de dados) e um booleano de IA. O que não pode sair são
// credenciais nem detalhes de ligação.
try {
  const response = await fetch(`${baseUrl}/api/health`, { cache: 'no-store' });
  const body = await response.json();
  const serialized = JSON.stringify(body ?? {});
  if (/password|secret|postgres(ql)?:\/\/|connectionString|access[_-]?key/i.test(serialized)) {
    failures.push('/api/health expõe credenciais ou detalhes de ligação à base de dados');
  }
  if (body?.database && typeof body.database === 'object') {
    const extraKeys = Object.keys(body.database).filter((key) => !['configured', 'connected'].includes(key));
    if (extraKeys.length > 0) failures.push(`/api/health expõe campos de base de dados não previstos: ${extraKeys.join(', ')}`);
  }
} catch (error) {
  failures.push(`/api/health não pôde ser verificado: ${error instanceof Error ? error.message : String(error)}`);
}

// Versão efetivamente publicada: commit do build vs. commit esperado.
let publishedCommit = null;
try {
  const response = await fetch(`${baseUrl}/api/version`, { cache: 'no-store' });
  if (!response.ok) {
    failures.push(`/api/version respondeu ${response.status}; o build publicado não tem estampilha de versão`);
  } else {
    const body = await response.json();
    publishedCommit = typeof body.commit === 'string' ? body.commit.toLowerCase() : null;
    if (!publishedCommit) failures.push('/api/version não devolve o commit do build');
    if (expectedCommit && publishedCommit && publishedCommit !== expectedCommit) {
      failures.push(`commit publicado ${publishedCommit.slice(0, 7)} ≠ esperado ${expectedCommit.slice(0, 7)} (deploy desatualizado)`);
    }
  }
} catch (error) {
  failures.push(`/api/version não pôde ser verificado: ${error instanceof Error ? error.message : String(error)}`);
}

// O HTML tem de ser sempre revalidado; os assets com hash podem ser imutáveis.
try {
  const response = await fetch(`${baseUrl}/`, { cache: 'no-store' });
  const cacheControl = response.headers.get('cache-control') || '';
  if (!/no-cache|no-store/.test(cacheControl)) {
    failures.push(`/ tem Cache-Control "${cacheControl || 'ausente'}"; o shell da SPA não pode ser cacheado`);
  }
  const html = await response.text();
  const asset = html.match(/\/assets\/[A-Za-z0-9._-]+\.(?:js|css)/)?.[0];
  if (asset) {
    const assetResponse = await fetch(`${baseUrl}${asset}`, { method: 'HEAD' });
    const assetCache = assetResponse.headers.get('cache-control') || '';
    if (assetResponse.ok && !/immutable/.test(assetCache)) {
      failures.push(`${asset} com Cache-Control "${assetCache || 'ausente'}"; esperado immutable`);
    }
  }
} catch (error) {
  failures.push(`Caching de / e assets não pôde ser verificado: ${error instanceof Error ? error.message : String(error)}`);
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`[verify-production-surface] ${failure}`);
  process.exit(1);
}

console.log(
  `[verify-production-surface] OK: ${baseUrl} não expõe fontes/sourcemaps, serve o commit ${publishedCommit?.slice(0, 7) ?? 'desconhecido'}`
  + `${expectedCommit ? ` (esperado ${expectedCommit.slice(0, 7)})` : ''} e aplica cache correto em HTML e assets.`,
);

import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'production';

// Falha rápida e acionável quando um deploy de produção não tem base de dados.
// Sem PostgreSQL o estado vai para JSON no disco efémero do serviço e perde-se
// a cada deploy/restart — o sintoma típico de "funciona local, em produção
// desaparece". A verificação fica no entrypoint (e não em `server.ts`) para que
// os testes possam importar o módulo sem infraestrutura.
const connectionString = (process.env.DATABASE_URL || process.env.DATABASE_POOLER_URL)?.trim();
if (!connectionString && process.env.GUIGUI_ALLOW_EPHEMERAL_DATA !== 'true') {
  console.error(
    '[Guigui.com] DATABASE_URL/DATABASE_POOLER_URL não está definida. Em produção o estado tem de viver em PostgreSQL; '
    + 'defina a variável no painel da plataforma ou, conscientemente, GUIGUI_ALLOW_EPHEMERAL_DATA=true.',
  );
  process.exit(1);
}

const projectDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { runPlatformEntrypoint } = await import('../dist/platform-preflight.mjs');

try {
  await runPlatformEntrypoint(
    process.env,
    path.resolve(projectDirectory, 'data'),
    () => import('../dist/server.mjs'),
  );
} catch (error) {
  // O esquema é verificado no arranque; migrações pendentes devem parar o
  // deploy com uma mensagem acionável (npm run db:migrate), nunca servir com
  // tabelas em falta.
  if (error?.name === 'SchemaOutOfDateError') {
    console.error(`[Guigui.com] ${error.message}`);
    process.exit(1);
  }
  // Base configurada mas inacessível (host/porta errados, firewall, DB parada):
  // mensagem accionável em vez da stack crua. Continua a falhar o arranque —
  // servir sem PostgreSQL perderia estado —, mas diz o que verificar.
  if (['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET'].includes(error?.code)) {
    console.error(
      `[Guigui.com] Não foi possível ligar à base de dados (${error.code} em ${error.address || 'host desconhecido'}:${error.port || '?'}). `
      + 'Confirme DATABASE_URL/DATABASE_POOLER_URL, que o PostgreSQL aceita ligações deste host e que a firewall/SSL permitem a porta.',
    );
    process.exit(1);
  }
  throw error;
}

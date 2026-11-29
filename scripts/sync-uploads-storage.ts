/**
 * Sincroniza public/uploads para object storage compatível com S3 — Cloudflare
 * R2, Backblaze B2, Amazon S3 ou MinIO — de onde o servidor serve os ficheiros
 * que não existem no disco de produção.
 *
 * Motivo: public/uploads está no .gitignore e o disco do Render/Vercel é
 * efémero, por isso as imagens de seed (lote africano) nunca chegariam a um
 * deploy. O repositório fica leve: as fotos vivem no bucket.
 *
 * Uso:
 *   npm run uploads:sync -- --dry-run      # lista o que faria, sem credenciais
 *   npm run uploads:sync                   # envia (só public/uploads/africa)
 *   npm run uploads:sync -- --only=         # envia public/uploads inteiro
 *
 * Variáveis de ambiente:
 *   S3_ENDPOINT           https://<account>.r2.cloudflarestorage.com (R2) ou
 *                         https://s3.eu-central-1.amazonaws.com (S3)
 *   S3_REGION             região; "auto" na R2
 *   S3_BUCKET             nome do bucket
 *   S3_ACCESS_KEY_ID      chave de acesso
 *   S3_SECRET_ACCESS_KEY  chave secreta
 *   S3_PREFIX             prefixo das chaves no bucket (default: uploads)
 *   UPLOADS_CDN_BASE_URL  URL pública desse prefixo, ex. https://cdn.exemplo/uploads
 *
 * Idempotente: compara o tamanho remoto com o local e só envia o que mudou.
 */
import 'dotenv/config?override=true';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const UPLOADS_ROOT = path.resolve(process.cwd(), 'public', 'uploads');

const MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
};

type Options = { dryRun: boolean; only: string };

function parseOptions(argv: string[]): Options {
  const dryRun = argv.includes('--dry-run');
  const onlyArg = argv.find((arg) => arg.startsWith('--only='));
  const only = onlyArg ? onlyArg.slice('--only='.length).replace(/^\/+|\/+$/g, '') : 'africa';
  return { dryRun, only };
}

function listFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) out.push(full);
    }
  };
  walk(root);
  return out.sort();
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Variável ${name} em falta.`);
  return value;
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const sourceRoot = options.only ? path.join(UPLOADS_ROOT, options.only) : UPLOADS_ROOT;
  if (!statSync(sourceRoot, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`Pasta inexistente: ${path.relative(process.cwd(), sourceRoot)}`);
  }

  const files = listFiles(sourceRoot);
  const totalBytes = files.reduce((sum, file) => sum + statSync(file).size, 0);
  const relativeLabel = path.relative(UPLOADS_ROOT, sourceRoot) || '.';
  console.log(
    `[uploads] origem=${relativeLabel} ficheiros=${files.length} tamanho=${(totalBytes / 1024 / 1024).toFixed(1)} MB`,
  );

  if (options.dryRun) {
    for (const file of files.slice(0, 10)) {
      console.log(`  ${path.relative(UPLOADS_ROOT, file).replace(/\\/g, '/')}`);
    }
    if (files.length > 10) console.log(`  … e mais ${files.length - 10}`);
    console.log('[uploads] dry-run: nada foi enviado.');
    return;
  }

  const prefix = (process.env.S3_PREFIX?.trim() || 'uploads').replace(/^\/+|\/+$/g, '');
  const bucket = requireEnv('S3_BUCKET');
  const client = new S3Client({
    region: process.env.S3_REGION?.trim() || 'auto',
    endpoint: requireEnv('S3_ENDPOINT'),
    credentials: {
      accessKeyId: requireEnv('S3_ACCESS_KEY_ID'),
      secretAccessKey: requireEnv('S3_SECRET_ACCESS_KEY'),
    },
    forcePathStyle: true,
  });

  let uploaded = 0;
  let skipped = 0;
  let uploadedBytes = 0;
  const failures: Array<{ file: string; error: string }> = [];

  const syncFile = async (file: string): Promise<void> => {
    const relative = path.relative(UPLOADS_ROOT, file).replace(/\\/g, '/');
    const key = `${prefix}/${relative}`;
    const size = statSync(file).size;
    try {
      const head = await client
        .send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
        .catch(() => null);
      if (head && Number(head.ContentLength) === size) {
        skipped += 1;
        return;
      }
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: readFileSync(file),
          ContentLength: size,
          ContentType: MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
          CacheControl: 'public, max-age=604800',
        }),
      );
      uploaded += 1;
      uploadedBytes += size;
      if (uploaded % 25 === 0) console.log(`[uploads] ${uploaded} enviados…`);
    } catch (error) {
      failures.push({ file: relative, error: error instanceof Error ? error.message : String(error) });
    }
  };

  const CONCURRENCY = 8;
  for (let index = 0; index < files.length; index += CONCURRENCY) {
    await Promise.all(files.slice(index, index + CONCURRENCY).map(syncFile));
  }

  console.log(
    `[uploads] enviados=${uploaded} (${(uploadedBytes / 1024 / 1024).toFixed(1)} MB) inalterados=${skipped} falhas=${failures.length}`,
  );
  for (const failure of failures.slice(0, 10)) {
    console.error(`  ${failure.file}: ${failure.error}`);
  }
  if (failures.length > 0) process.exitCode = 1;

  const cdnBase = process.env.UPLOADS_CDN_BASE_URL?.trim();
  if (!cdnBase) {
    console.warn('[uploads] aviso: UPLOADS_CDN_BASE_URL não está definido; o servidor não servirá do bucket.');
  } else {
    console.log(`[uploads] URL pública: ${cdnBase.replace(/\/+$/, '')}/${path.relative(UPLOADS_ROOT, files[0] ?? '').replace(/\\/g, '/')}`);
  }
}

main().catch((error) => {
  console.error('[uploads] FALHOU:', error instanceof Error ? error.message : error);
  process.exit(1);
});

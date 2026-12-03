# Hospedagem da base de dados (PostgreSQL gerido)

Este documento prepara a ligação do Guigui.com a um PostgreSQL gerido. Não
contém credenciais: os valores reais ficam no painel do serviço/gestor de
segredos e nunca no repositório.

## 1. Fornecedor escolhido: Neon (região Frankfurt)

Requisitos do projecto: PostgreSQL 16+, TLS, pooling, backups, região próxima
de Portugal/Guiné-Bissau e custo baixo no arranque.

| Critério | Neon | Supabase | Render Postgres |
| --- | --- | --- | --- |
| Plano gratuito | Permanente, 1 GB, sem cartão | 500 MB, projecto pausa após 1 semana sem actividade | Base **expira 30 dias** após criação |
| Pooling | PgBouncer, hostname `-pooler`, até 10 000 ligações | Pooler partilhado (dedicado em planos pagos) | Só em bases pagas |
| Backups | Restauro de 6 h no free; histórico maior em pagos | Diários só no Pro; PITR é add-on pago | PITR 3 dias no Hobby (pago) |
| Migrações | Ramo/branch separado para ensaio | — | — |
| Região UE | `aws-eu-central-1` (Frankfurt) | Frankfurt | Frankfurt |

**Decisão:** Neon em Frankfurt. O plano gratuito é permanente e inclui pooling
e restauro de 6 horas, suficiente para o lançamento; a mesma região do serviço
web (Render Frankfurt) mantém a latência baixa. O `neondb_owner` tem
`BYPASSRLS` (membro de `neon_superuser`), condição que o arranque exige nesta
fase (ver §2).

Alternativas só se houver requisito de compliance ou dados já no Supabase.
**Não** usar a base gratuita do Render para produção: expira em 30 dias e
perde-se o estado.

## 2. Postura de RLS (importante antes de escolher o papel)

`server.ts` chama `assertRlsPosture()` antes de escutar. A aplicação actual não
aplica identidade por pedido (`withDbIdentity(..., { system: true })`), por isso
o papel de ligação **tem de ter `BYPASSRLS` ou ser superuser**; caso contrário
o processo recusa arrancar (evita servir zero linhas em silêncio).

Verificação no SQL editor do fornecedor:

```sql
select current_user, r.rolsuper, r.rolbypassrls
  from pg_roles r where r.rolname = current_user;
```

Esperado: `rolbypassrls = true` (Neon: `neondb_owner`). Quando a identidade por
pedido estiver concluída, pode passar-se a um papel de menor privilégio com
`RLS_ENABLED=1` — nessa altura este documento e `db/README.md` devem ser
actualizados em conjunto.

## 3. Variáveis de ambiente

Definir no painel do serviço (Render: `sync: false`; nunca em `.env` versionado).

| Variável | Conteúdo | Obrigatória | Notas |
| --- | --- | --- | --- |
| `DATABASE_URL` | Connection string **direct** do Neon, com `?sslmode=require` | Sim | Usada por runtime, `db:migrate` e backups. |
| `DATABASE_POOLER_URL` | Connection string **pooled** (`...-pooler...`) | Não | O código usa `DATABASE_URL \|\| DATABASE_POOLER_URL`: se ambas existirem, **a pooler é ignorada**. |
| `DATABASE_POOL_MIN` / `DATABASE_POOL_MAX` | 1 / 5 (por omissão) | Não | Por instância. Com 1 instância, 5 ligações chegam. |
| `DATABASE_POOL_MAX_USES` | 200 | Não | Recicla ligações. |
| `DATABASE_POOL_IDLE_TIMEOUT_MS` | 30000 | Não | |
| `DATABASE_POOL_CONNECTION_TIMEOUT_MS` | 10000 | Não | |
| `RLS_ENABLED` | `0` nesta fase | Não | `1` só com identidade por pedido implementada. |
| `APP_URL` | URL pública (ex.: `https://guigui.onrender.com`) | Sim | Usada em links e CORS. |
| `CORS_ALLOWED_ORIGINS` | Mesma origem pública | Sim | |
| `TRUST_PROXY` | `1` atrás de proxy do fornecedor | Recomendada | |
| `GUIGUI_BACKUP_DIR` | directório persistente/fora do contentor | Sim se agendar backups | |
| `GUIGUI_BACKUP_ENCRYPTION_KEY` | segredo gerado (`openssl rand -hex 32`) | Sim | Nunca no repositório. |
| `GUIGUI_BACKUP_INTERVAL_HOURS` / `GUIGUI_BACKUP_RETENTION` | 24 / 7 | Não | |
| `GUIGUI_BACKUP_REPLICA_DIR` | destino secundário | Recomendada | Cópia fora do serviço. |
| `PG_DUMP_PATH` / `PG_RESTORE_PATH` | caminho do cliente PostgreSQL no host | Conforme imagem | Predefinição no Windows aponta para PG 17. |
| `PORT` | **não definir** no Render | — | O fornecedor injecta. |

Nunca definir `DATABASE_URL` com o papel errado, nem repetir a password em
logs, URLs públicas ou artefactos de build.

### Pooler vs. directa

- **Runtime:** ligação directa com `DATABASE_POOL_MAX=5` é suficiente para uma
  instância. O pooler só é necessário com muitas instâncias efémeras.
- **Se usar pooler no runtime:** `DATABASE_URL` passa a ser a pooled e as
  migrações/backups correm à parte com a directa explícita:

  ```bash
  DATABASE_URL="<direct>" npm run db:migrate
  DATABASE_URL="<direct>" npm run backup:postgres
  ```

- **Migrações e `pg_dump` não devem passar pelo pooler** (modo transacção):
  precisam de sessão contínua, `SET` de sessão e locks.

## 4. SSL / TLS

- Manter `?sslmode=require` na connection string (Neon acrescenta
  `channel_binding=require`). O `pg` lê o `sslmode` da URL; não é preciso código.
- **Nunca** desactivar TLS nem usar `rejectUnauthorized: false`.
- Se a verificação do certificado falhar na imagem do serviço, instalar a CA do
  fornecedor e apontar `NODE_EXTRA_CA_CERTS` para ela.
- Confirmação em runtime:

  ```sql
  select ssl, version, cipher from pg_stat_ssl where pid = pg_backend_pid();
  ```

## 5. Passo-a-passo de deploy

1. **Criar o projecto** no Neon: região `aws-eu-central-1`, PostgreSQL 16+,
   base `guigui`. Criar um branch `production` (o `main` fica para ensaios de
   migração).
2. **Copiar duas strings** em *Connect*: a directa e a pooled (toggle
   *Connection pooling*). Guardar no gestor de segredos — não no chat, não no
   repositório.
3. **Pré-voo do papel** (§2). Se `rolbypassrls` for falso, parar: o arranque
   vai recusar servir.
4. **Definir as variáveis** da §3 no painel do serviço web. Confirmar que
   `APP_URL`/`CORS_ALLOWED_ORIGINS` são a URL pública final e que `PORT` não
   está fixo.
5. **Primeiro deploy.** `npm ci && npm run build`, depois `npm start`. O
   `prestart` corre `db:migrate` e aplica as 47 migrações; se alguma ficar
   pendente ou divergente, o arranque/deploy falha com instrução accionável.
6. **Verificar o esquema:**

   ```bash
   DATABASE_URL="<direct>" npm run db:check
   DATABASE_URL="<direct>" npm run audit:db        # 0 falhas (2 avisos históricos)
   DATABASE_URL="<direct>" npm run audit:consistency
   ```

7. **Verificar a aplicação:**

   ```bash
   curl -sS https://<host>/api/health
   # {"status":"ok","database":{"configured":true,"connected":true},...}
   curl -sS https://<host>/api/version
   ```

   `status:"degraded"` com `connected:false` significa que o serviço arrancou
   mas não fala com o PostgreSQL: rever `DATABASE_URL`, SSL e firewall do
   fornecedor. `configured:false` significa que a variável não chegou ao
   processo (modo JSON, estado perde-se no restart).
8. **Fumo funcional:** login de teste, listagem de eventos, compra em sandbox e
   leitura de bilhete. Confirmar que o registo em `audit_logs` aparece.
9. **Backups** (§6) e só então abrir o tráfego.

### Rollback

- **Aplicação:** voltar ao deploy anterior no painel. O esquema é
  forward-only; migrações são idempotentes, por isso reaplicar não duplica.
- **Base:** criar um branch a partir do ponto anterior (Neon *Restore*) e
  apontar `DATABASE_URL` para esse branch. Nunca editar migrações já aplicadas
  em produção; corrigir com uma migração nova.

## 6. Backups e recuperação

Duas camadas, porque uma só não cobre erro humano nem falha do fornecedor:

1. **PITR do fornecedor** (Neon: restauro até 6 h no free, mais em planos
   pagos). É a recuperação rápida para “apaguei/alterei há minutos”.
2. **Dump lógico** para fora do serviço:

   ```bash
   DATABASE_URL="<direct>" npm run backup:postgres
   DATABASE_URL="<direct>" npm run backup:postgres:verify   # valida o dump
   ```

   Agendar (cron/Job do fornecedor) com `GUIGUI_BACKUP_DIR` persistente e
   `GUIGUI_BACKUP_REPLICA_DIR` noutro local. O dump é `pg_dump --format=custom`;
   garantir que `PG_DUMP_PATH`/`PG_RESTORE_PATH` existem na imagem.

3. **Ensaio de restauro** (mensal, obrigatório): restaurar o dump numa base
   nova, correr `npm run db:migrate` e `npm run audit:consistency`, e só depois
   considerar o backup válido. Um backup nunca testado não é um backup.

Objectivos actuais: RPO 24 h (até o dump externo estar automatizado; o PITR
reduz para minutos), RTO 4 h. Documentar data/hora e resultado de cada ensaio.

## 7. Checklist de aceitação

- [ ] Projecto Neon em Frankfurt, branch `production` protegido.
- [ ] `select rolsuper, rolbypassrls` = `true` no papel de runtime.
- [ ] `DATABASE_URL` com `sslmode=require`; nenhuma credencial em git/logs.
- [ ] `npm run db:check` = 0 pendentes; `audit:db` = 0 falhas.
- [ ] `/api/health` = `ok` + `connected:true`; `/api/version` com o commit certo.
- [ ] Compra sandbox + validação de bilhete a funcionar.
- [ ] Backup agendado, replicado e um restauro ensaiado.
- [ ] `ENABLE_DEMO_ACCOUNTS=false` em produção pública.

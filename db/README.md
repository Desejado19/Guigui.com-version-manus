# Base de dados PostgreSQL

Esta pasta é a **única** origem de DDL do Guigui.com. O servidor nunca cria
tabelas em runtime: o utilizador de produção pode não ter `CREATE TABLE`, e uma
migração em falta deve falhar no deploy, não no primeiro pedido.

```
db/
  migrations/   DDL versionado (única fonte de verdade do esquema)
  seeds/        dados sintéticos de grande volume (não usados em produção)
```

O runtime usa PostgreSQL quando `DATABASE_URL` (ou `DATABASE_POOLER_URL`) está
definida e recorre aos repositórios JSON apenas como fallback explícito de
desenvolvimento.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run db:migrate` | Aplica as migrações pendentes e regista o checksum. |
| `npm run db:check` | Só verifica (sem DDL); sai 1 se houver pendentes/divergentes. |
| `npm run audit:db` | Auditoria do esquema: migrações, RLS, índices e registo. |
| `npm run verify:rls` | Prova de acesso RLS por identidade, numa sessão real do papel. |
| `npm run audit:consistency` | Auditoria de coerência dos dados (somente leitura). |
| `npm run repair:consistency` | Reparação idempotente dos dados (dry-run por omissão). |
| `npm run backup:postgres` | Backup lógico antes de mexer em dados. |

`audit:db` é o gate antes de hospedar: falha se houver migração pendente ou
divergente, tabela sem RLS/política, chave estrangeira sem índice, índice
duplicado ou registo de migrações legado.

## Mapa das migrações

As migrações são a única fonte de DDL e são aplicadas por ordem alfabética; por
isso não são separadas em pastas por tipo (isso mudaria a ordem e o histórico).
Este mapa é o índice de responsabilidades:

| Intervalo | Responsabilidade |
| --- | --- |
| `001` | Esquema base: utilizadores, empresas, eventos, bilhetes, pedidos, pagamentos e validações. |
| `002–011` | Funcionalidades: comunicação, marketing agendado, avaliações, ciclo de vida do bilhete, aprovação de empresas, reservas, snapshot de evento, catálogo de categorias e moderação central. |
| `012–014` | Row Level Security: tabelas principais, `app_state`/sessões e restantes tabelas. |
| `015–038` | Evolução funcional: perfil de admin, finanças, catálogo comercial, localidades, stories, equipas, identidade Google, institucional, recuperação de password, onboarding e monitorização. |
| `039` | Índices em chaves estrangeiras de consultas quentes. |
| `040–041` | Tipos de bilhete personalizáveis, inventário completo de RLS/políticas e índices em falta. |
| `042–045` | Políticas independentes do papel (`TO PUBLIC`) e visibilidade pública de stories, destaques e engagement. |

Tabelas, relações e `CONSTRAINT`s vivem nas migrações que as introduzem; não há
views nem triggers de negócio — a lógica está nos serviços do servidor. Se no
futuro forem necessários, entram em migrações próprias com o prefixo seguinte.

`db/seeds/` contém apenas dados sintéticos de volume (1000/10000 registos),
guardados por uma verificação de `server_version_num = 18`; não são usados em
produção. Os dados de demonstração (30 empresas + 50 cidadãos) são criados por
`scripts/seed-demo-dataset.ts` (`npm run db:seed-demo`, idempotente).

## Regras das migrações

1. **Prefixo único de três dígitos** (`042_descricao.sql`). Novos ficheiros não
   podem repetir um número já usado.
2. **Idempotência obrigatória**: `IF NOT EXISTS`, `DROP … IF EXISTS` antes de
   `ADD CONSTRAINT`, `ON CONFLICT` em inserções. O migrador reaplica ficheiros
   cujo checksum mudou, por isso um comando não idempotente quebra o deploy.
3. **Ficheiros aplicados são imutáveis.** Corrigir uma migração antiga altera o
   checksum, marca-a como divergente e força reaplicação. Preferir sempre uma
   migração nova. (As migrações `016`, `017` e `020` foram apenas endurecidas
   com `DROP CONSTRAINT IF EXISTS`, sem mudar o efeito.)
4. **Duplicados históricos congelados**: `002_*`, `003_*` foram aplicados antes
   desta regra. Renomeá-los desalinharia `guigui_schema_migrations`; ficam como
   estão e o `audit:db` avisa (não falha) enquanto existirem.
5. Uma migração com DML deve ser segura em segunda execução (ex.: `034` só toca
   pedidos com `fee_policy IS NULL`).

O registo é `guigui_schema_migrations` (`filename`, `checksum`, `applied_at`).
A antiga `schema_migrations` foi removida pela `041` por estar vazia.

## Row Level Security

O papel `guigui_app` (sem login, sem superuser, sem `BYPASSRLS`) é criado na
`012`; as políticas usam `app.user_id`, `app.role` e `app.business_id`.

- `012` — tabelas relacionais principais.
- `013` — `app_state` e sessões.
- `014` — comunicação, moderação, catálogo, RBAC e infraestrutura.
- `041` — fecha o inventário: **todas** as tabelas criadas em `015–040` passam a
  ter RLS e política (catálogo público, âmbito de empresa/utilizador, stories e
  infraestrutura só para administração).
- `042` — desacopla as políticas do nome do papel (`TO PUBLIC`). Isto é o que
  impede o cenário "RLS activo + papel sem política = zero linhas": qualquer
  papel com privilégio de tabela fica sujeito às mesmas regras, decididas por
  `app.user_id`/`app.role`/`app.business_id`.
- `043` — a leitura pública de `story_highlight_items` deixa de ser `USING
  (true)`: exige a story do item pública (active, aprovada, `public`, não
  expirada) e a capa do destaque público, quando existe.
- `044` — a leitura pública de `story_highlights` deixa de ser `USING (true)`:
  a story de capa, quando existe, tem de ser pública (active, aprovada,
  `public`, não expirada).
- `045` — a leitura pública de `story_views`, `story_likes`, `story_reactions`,
  `story_poll_votes` e `story_replies` passa a exigir a story pai pública pelo
  mesmo predicado; `_own` e `_admin` mantêm-se.

Estado actual do runtime: liga-se como `postgres` (superuser, `BYPASSRLS`) e só
usa `withDbIdentity(..., { system: true })`, que não faz `SET ROLE`. As políticas
são, por isso, defesa em profundidade **dormente**.

### Papel de ligação em produção

Há duas posturas válidas, e a escolha tem consequências diferentes:

1. **Ligação com `BYPASSRLS`/superuser (actual).** O RLS não filtra nada; a
   separação depende do código Express. Simples, mas sem defesa em profundidade.
2. **Ligação de menor privilégio (`NOLOGIN` + membro de `guigui_app`) com
   `RLS_ENABLED=1`.** Nesse modo, `db.ts` faz `SET LOCAL ROLE guigui_app` +
   `set_config` por consulta. As consultas que corram *sem* identidade (login,
   registo, saúde, seeds) passam a ver apenas o catálogo público e falham
   escritas — têm de ser explicitamente marcadas `system: true` e a ligação
   precisa de `BYPASSRLS` para elas, ou de correr noutro pool.

Regra: **nunca** ligar em produção com um papel sem `BYPASSRLS` enquanto
`RLS_ENABLED` não estiver a 1 e todos os caminhos de sistema estiverem marcados.
O arranque recusa servir nesse caso (`assertRlsPosture` em `server/db.ts`), porque
nenhum caminho HTTP aplica hoje identidade real: login, listagens e escritas
ficariam sem acesso, silenciosamente. A `042` garante que, uma vez ligado, nenhuma
política fica presa a `guigui_app` e deixa o papel sem acesso por engano.

`npm run verify:rls` prova, numa transacção com `SET LOCAL ROLE`, que anónimo,
cidadão, empresa e admin vêem o que devem (o admin vê exactamente o mesmo que o
dono em todas as tabelas) e que um papel novo, sem privilégios especiais, vê o
mesmo que `guigui_app`. `npm run audit:db` garante que nenhuma tabela nova fica
sem RLS/política e que nenhuma política volta a ficar presa a um papel.

## Índices

Toda a chave estrangeira deve ter índice na coluna de origem. A `039` cobriu as
consultas quentes; a `041` completou as restantes 65 e removeu um índice
duplicado em `stories`. Antes de adicionar um índice, confirme que não existe um
índice composto que já sirva a primeira coluna.

## Testes de integração

1. Criar uma base vazia para testes.
2. Definir `TEST_DATABASE_URL` (ex.: `postgres://user:pass@localhost:5432/guigui_test`).
3. `npm run test:integration`.

Sem `TEST_DATABASE_URL`, estes testes são ignorados e `npm run test:unit`
continua a passar sem base de dados.

## Operação, RPO e RTO

- RPO alvo local: 24 horas até existir backup externo automatizado.
- RTO alvo local: 4 horas, condicionado a PostgreSQL e ao snapshot JSON.
- Antes de migrar: `npm run backup:postgres` e `npm run backup:json`; guardar
  fora do processo da aplicação.
- Restaurar primeiro num ambiente de teste, aplicar `db:migrate` e validar
  contagens, `audit:consistency` e os fluxos de pagamento/bilhete.
- Backups externos, encriptação em repouso e teste automatizado de restauração
  continuam pendentes para produção.

## Preparação para hospedagem

Guia completo (fornecedor, SSL, variáveis, deploy e backup):
[`docs/DATABASE-HOSTING.md`](../docs/DATABASE-HOSTING.md).

1. **Criar a base e o papel de ligação.** PostgreSQL 16+ (os seeds sintéticos
   exigem 18). O papel de runtime deve poder ler/escrever as tabelas e, nesta
   fase, ter `BYPASSRLS`; caso contrário o arranque recusa servir
   (`assertRlsPosture`).
2. **Definir variáveis no painel do serviço** (nunca no repositório):
   `DATABASE_URL` (ou `DATABASE_POOLER_URL` para o pooler), `RLS_ENABLED`,
   `DATABASE_POOL_MIN`/`DATABASE_POOL_MAX`, `APP_URL`, `CORS_ALLOWED_ORIGINS` e
   os segredos de sessão. Use `?sslmode=require` na connection string quando o
   fornecedor exigir TLS.
3. **Aplicar o esquema antes de servir.** `npm start` corre `prestart` →
   `db:migrate`, que aplica as pendentes e falha o deploy se o esquema ficar
   desactualizado. Para verificar sem alterar: `npm run db:check`.
4. **Semear apenas o necessário.** Em produção não correr `db/seeds/*` nem
   `db:seed-demo`; criar o primeiro administrador pelo fluxo da aplicação.
5. **Validar depois do deploy:** `GET /api/health` (200 e
   `database.connected=true`), `npm run audit:db`, `npm run audit:consistency` e
   login/compra de teste. `database.configured=false` significa que o serviço
   arrancou em modo JSON e vai perder estado no próximo restart.
6. **Backups:** agendar `npm run backup:postgres` com destino fora do serviço e
   testar a restauração numa base nova antes de confiar no RPO.

Com uma base configurada mas inacessível, o arranque **falha** com a indicação
do código (`ECONNREFUSED`/`ENOTFOUND`), host e porta a verificar. É
intencional: servir sem PostgreSQL perderia estado em silêncio. Sem
`DATABASE_URL` (modo JSON explícito, apenas desenvolvimento) o servidor arranca
e `/api/health` responde `database.configured=false`, que o frontend usa para
não ficar à espera.

## Regras gerais

- Nunca colocar credenciais reais em `.env.example`.
- Não apagar os JSON durante a migração; o fallback deve ser explícito.
- Validar contagens e referências depois de cada importação.

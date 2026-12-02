/**
 * Fonte única das credenciais das contas de demonstração.
 *
 * Existe em `.mjs` (e não em `.ts`) para poder ser importada tanto pelo
 * servidor/scripts TypeScript como pelos scripts `.mjs` executados por
 * `node`, sem duplicar valores. Qualquer alteração a uma conta demo faz-se
 * aqui; nunca copiar as palavras-passe para outro ficheiro.
 *
 * Nota: as contas `*.seedNN@guigui.test` usam `DEMO_SEED_PASSWORD`; as três
 * contas fixas (`*.teste@guigui.com`) têm palavras-passe próprias porque já
 * existiam antes do seed.
 */

export const DEMO_CREDENTIALS = Object.freeze({
  admin: Object.freeze({
    email: 'admin.teste@guigui.com',
    password: 'Guigui2026!',
  }),
  citizen: Object.freeze({
    email: 'cidadao.teste@guigui.com',
    password: 'Guigui@2026!',
  }),
  business: Object.freeze({
    email: 'empresa.teste@guigui.com',
    password: 'Guigui@2026!',
  }),
});

/** Palavra-passe única das contas criadas por `db:seed-demo` e seeds afins. */
export const DEMO_SEED_PASSWORD = 'Guigui2026!';

/** Palavra-passe por email das três contas demo fixas. */
export const DEMO_PASSWORDS_BY_EMAIL = Object.freeze({
  [DEMO_CREDENTIALS.admin.email]: DEMO_CREDENTIALS.admin.password,
  [DEMO_CREDENTIALS.citizen.email]: DEMO_CREDENTIALS.citizen.password,
  [DEMO_CREDENTIALS.business.email]: DEMO_CREDENTIALS.business.password,
});

/**
 * Resolve a palavra-passe de uma conta demo a partir do email. As contas das
 * seeds (`*.seedNN@guigui.test`, `*.africaNN@…`, `*.showcaseNN@…`) usam todas
 * `DEMO_SEED_PASSWORD`; qualquer outro email cai nesse valor por omissão.
 */
export function demoPasswordForEmail(email) {
  const key = String(email ?? '').trim().toLowerCase();
  return DEMO_PASSWORDS_BY_EMAIL[key] ?? DEMO_SEED_PASSWORD;
}

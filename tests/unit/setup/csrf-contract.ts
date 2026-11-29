/**
 * Contrato CSRF para os testes unitários que arrancam o servidor Express real.
 *
 * A aplicação exige, em métodos que alteram estado, `Origin` (ou `Referer`)
 * do próprio site, o cookie `_csrf` e o cabeçalho `X-CSRF-Token` com o mesmo
 * valor (duplo envio). Os testes falam com o servidor por `fetch` cru, sem o
 * jar de cookies nem o wrapper da SPA, por isso recebiam sempre
 * 403 CSRF_ORIGIN_MISSING / CSRF_TOKEN_MISSING antes de a rota correr.
 *
 * Este setup faz o papel do browser: pede o token uma vez por origem, envia
 * `Origin`/`Referer` e acrescenta `_csrf` ao cookie explícito de cada pedido.
 * A validação no servidor não é alterada — continua a rejeitar pedidos sem
 * origem ou com tokens diferentes.
 */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const CSRF_COOKIE = '_csrf';
const CSRF_COOKIE_PATTERN = /(?:^|;\s*)_csrf=/;

const originalFetch = globalThis.fetch;
const tokenByOrigin = new Map<string, Promise<string>>();

function localOrigin(value: unknown): string | undefined {
  const raw = typeof value === 'string'
    ? value
    : typeof (value as { url?: unknown })?.url === 'string'
      ? (value as { url: string }).url
      : String(value);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (!/^https?:$/.test(url.protocol) || !LOOPBACK_HOSTS.has(url.hostname)) return undefined;
  return url.origin;
}

function fetchToken(origin: string): Promise<string> {
  const cached = tokenByOrigin.get(origin);
  if (cached) return cached;
  const pending = originalFetch(`${origin}/api/csrf`)
    .then(async (response) => {
      const payload = await response.json().catch(() => ({})) as { csrfToken?: unknown };
      return typeof payload.csrfToken === 'string' ? payload.csrfToken : '';
    })
    .catch(() => '');
  tokenByOrigin.set(origin, pending);
  return pending;
}

globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
  const origin = localOrigin(input);
  const method = String(init?.method || 'GET').toUpperCase();
  if (!origin || SAFE_METHODS.has(method)) {
    return originalFetch(input as never, init);
  }

  const token = await fetchToken(origin);
  const headers = new Headers(init?.headers);
  if (!headers.has('Origin')) headers.set('Origin', origin);
  if (!headers.has('Referer')) headers.set('Referer', `${origin}/`);
  // Um teste pode já ter aplicado o contrato (por exemplo com outro token);
  // nesse caso o pedido já está completo e não deve ser reescrito.
  if (token && !headers.has('X-CSRF-Token')) {
    headers.set('X-CSRF-Token', token);
    // Um cookie explícito substitui o jar do `fetch`; sem `_csrf` aqui o
    // servidor recebia o cabeçalho mas não o cookie e respondia 403.
    const cookies = headers.get('Cookie') || '';
    if (!CSRF_COOKIE_PATTERN.test(cookies)) {
      headers.set('Cookie', [cookies.trim().replace(/;\s*$/, ''), `${CSRF_COOKIE}=${token}`].filter(Boolean).join('; '));
    }
  }
  return originalFetch(input as never, { ...init, headers });
}) as typeof globalThis.fetch;

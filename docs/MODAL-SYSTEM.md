# Sistema Global de Modais — Guigui.com

## Visão geral

Infraestrutura centralizada de modais reutilizável em toda a plataforma. Disponível em `src/ui/Modal*.tsx` e exportada via `src/ui/index.ts`.

## Componentes

- `Modal` — componente base (portal, acessibilidade, focus trap, scroll lock, animações).
- `ModalProvider` / `useModal` — gestão global (stack, abertura/fecho imperativo, prevenção de duplicados).
- `ConfirmModal` — confirmação (eliminar, cancelar, aprovar/rejeitar).
- `FormModal` — formulários (criar/editar), com prevenção de submissão duplicada.
- `DetailModal` — consulta de informações.
- `OperationModal` — processos multi-etapa.

## Props do Modal

`open`, `onClose`, `title`, `description`, `size` (sm/md/lg/xl/full), `closeOnOverlayClick`, `closeOnEscape`, `showCloseButton`, `children`, `footer`, `status` (idle/loading/success/error), `statusMessage`, `className`, `overlayClassName`, `initialFocusRef`.

## Uso declarativo

```tsx
import { Modal, ConfirmModal, FormModal } from '../ui';

<ConfirmModal
  open={open}
  onClose={() => setOpen(false)}
  title="Suspender empresa"
  message="Tem a certeza?"
  confirmLabel="Suspender"
  destructive
  onConfirm={async () => { await doSomething(); }}
/>
```

## Uso imperativo (useModal)

```tsx
const { openModal, closeModal } = useModal();
const id = openModal({ title: 'Detalhes', children: <Foo />, size: 'lg' });
// fechar: closeModal(id)
```

## Comportamento

- Fecha por botão X, Escape (quando permitido) e clique fora (quando apropriado).
- Bloqueia scroll do fundo; restaura foco anterior.
- Focus trap básico por Tab/Shift+Tab.
- ARIA: role="dialog", aria-modal, aria-labelledby/describedby, aria-live para status.
- Modais importantes não fecham ao clicar fora (`closeOnOverlayClick={false}`).
- Estados de carregamento/sucesso/erro via `status` + `statusMessage`.
- FormModal impede submissões duplicadas e não fecha automaticamente em caso de falha.

## Integração

O `ModalProvider` envolve a aplicação em `src/main.tsx`. Componentes podem importar de `../ui` ou `../../ui`.

## Módulos integrados (exemplo)

- Admin > Gestão de Empresas: suspensão de empresa via `ConfirmModal` (substitui `window.confirm`).

## Testes

- Build de produção: `npm run build` (OK).
- Typecheck: `npx tsc --noEmit` (0 erros).

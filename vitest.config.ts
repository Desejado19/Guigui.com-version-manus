import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'],
    environment: 'node',
    globals: true,
    setupFiles: ['tests/unit/setup/csrf-contract.ts'],
    reporters: ['default'],
    // Testes de componentes fazem render de dashboards inteiros; com demasiados
    // workers em paralelo o event loop fica sem CPU e testes normalmente rápidos
    // estouram o timeout por omissão. Limitar a concorrência elimina a causa.
    maxWorkers: 4,
  },
});

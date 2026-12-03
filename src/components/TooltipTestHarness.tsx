import React from 'react';
import { Tooltip } from '../ui';

export const TooltipTestHarness: React.FC = () => (
  <div
    className="fixed bottom-4 right-4 z-[1200] rounded-xl border border-slate-200 bg-white p-3 shadow-lg w-72"
    data-testid="tooltip-harness"
  >
    <div className="flex flex-wrap gap-2">
      <Tooltip content="Editar informações" position="top">
        <button type="button" className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold">Editar</button>
      </Tooltip>
      <Tooltip title="KPI" description="Valor total de vendas do mês." position="bottom">
        <button type="button" className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold">Vendas</button>
      </Tooltip>
      <Tooltip content="Ajuda" disabled>
        <button type="button" className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold">Desactivado</button>
      </Tooltip>
    </div>
  </div>
);

export default TooltipTestHarness;
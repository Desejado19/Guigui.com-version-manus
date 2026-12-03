import React from 'react';
import { useToast } from '../ui/ToastContext';

export const ToastTestHarness: React.FC = () => {
  const toast = useToast();
  return (
    <div className="fixed bottom-4 left-4 z-[1200] flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
      <button type="button" onClick={() => toast.success('Sucesso de teste', 'Operação concluída com sucesso.')}>success</button>
      <button type="button" onClick={() => toast.error('Erro de teste', 'Falha ao comunicar com o servidor.')}>error</button>
      <button type="button" onClick={() => toast.warning('Aviso de teste', 'Verifique os campos obrigatórios.')}>warning</button>
      <button type="button" onClick={() => toast.info('Info de teste', 'Processo em andamento.')}>info</button>
      <button type="button" onClick={() => { toast.success('Duplicado', 'Mensagem duplicada.'); toast.success('Duplicado', 'Mensagem duplicada.'); }}>dedup</button>
      <button type="button" onClick={() => { toast.success('Um'); toast.error('Dois'); toast.warning('Três'); toast.info('Quatro'); }}>simultaneous</button>
    </div>
  );
};

export default ToastTestHarness;
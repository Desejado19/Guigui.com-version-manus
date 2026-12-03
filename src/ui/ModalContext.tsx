import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Modal, type ModalProps } from './Modal';

export interface ModalEntry {
  id: string;
  props: Omit<ModalProps, 'open' | 'onClose'> & { onClose?: () => void };
}

interface ModalContextValue {
  openModal: (props: Omit<ModalProps, 'open' | 'onClose'> & { id?: string; onClose?: () => void }) => string;
  closeModal: (id?: string) => void;
  closeAll: () => void;
  isOpen: (id: string) => boolean;
}

const ModalContext = createContext<ModalContextValue | null>(null);

let counter = 0;
const genId = () => `modal-${++counter}-${Date.now()}`;

export const ModalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [stack, setStack] = useState<ModalEntry[]>([]);

  const openModal = useCallback<ModalContextValue['openModal']>((props) => {
    const id = props.id ?? genId();
    setStack((prev) => {
      if (prev.some((m) => m.id === id)) return prev;
      return [...prev, { id, props: { ...props, id } }];
    });
    return id;
  }, []);

  const closeModal = useCallback((id?: string) => {
    setStack((prev) => {
      if (!id) return prev.slice(0, -1);
      return prev.filter((m) => m.id !== id);
    });
  }, []);

  const closeAll = useCallback(() => setStack([]), []);

  const isOpen = useCallback((id: string) => stack.some((m) => m.id === id), [stack]);

  const value = useMemo<ModalContextValue>(
    () => ({ openModal, closeModal, closeAll, isOpen }),
    [openModal, closeModal, closeAll, isOpen],
  );

  return (
    <ModalContext.Provider value={value}>
      {children}
      {stack.map((entry) => (
        <Modal
          key={entry.id}
          open
          onClose={() => {
            entry.props.onClose?.();
            closeModal(entry.id);
          }}
          title={entry.props.title}
          description={entry.props.description}
          size={entry.props.size}
          closeOnOverlayClick={entry.props.closeOnOverlayClick}
          closeOnEscape={entry.props.closeOnEscape}
          showCloseButton={entry.props.showCloseButton}
          footer={entry.props.footer}
          status={entry.props.status}
          statusMessage={entry.props.statusMessage}
          className={entry.props.className}
          overlayClassName={entry.props.overlayClassName}
        >
          {entry.props.children}
        </Modal>
      ))}
    </ModalContext.Provider>
  );
};

export const useModal = (): ModalContextValue => {
  const ctx = useContext(ModalContext);
  if (!ctx) throw new Error('useModal deve ser usado dentro de <ModalProvider>.');
  return ctx;
};

export default ModalProvider;

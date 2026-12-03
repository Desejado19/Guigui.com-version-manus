import React from 'react';
import { Modal } from './Modal';

export interface OperationModalProps extends React.ComponentProps<typeof Modal> {
  stepLabel?: string;
}

export const OperationModal: React.FC<OperationModalProps> = ({ stepLabel, title, ...rest }) => {
  return (
    <Modal
      size="xl"
      closeOnOverlayClick={false}
      title={
        <div className="flex flex-col">
          {stepLabel && <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">{stepLabel}</span>}
          <span>{title}</span>
        </div>
      }
      {...rest}
    />
  );
};

export default OperationModal;

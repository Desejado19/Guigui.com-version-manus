import React, { useState } from 'react';
import { Modal } from './Modal';
import { Button } from './button';

export interface FormModalProps extends Omit<React.ComponentProps<typeof Modal>, 'footer' | 'children'> {
  children: React.ReactNode;
  submitLabel?: string;
  cancelLabel?: string;
  onSubmit: (e: React.FormEvent) => void | Promise<void>;
  isSubmitting?: boolean;
  submitDisabled?: boolean;
  footerExtra?: React.ReactNode;
}

export const FormModal: React.FC<FormModalProps> = ({
  children,
  submitLabel = 'Guardar',
  cancelLabel = 'Cancelar',
  onSubmit,
  isSubmitting = false,
  submitDisabled = false,
  footerExtra,
  onClose,
  ...rest
}) => {
  const [internalSubmitting, setInternalSubmitting] = useState(false);
  const submitting = isSubmitting || internalSubmitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setInternalSubmitting(true);
    try {
      await onSubmit(e);
    } finally {
      setInternalSubmitting(false);
    }
  };

  return (
    <Modal
      {...rest}
      onClose={() => {
        if (submitting) return;
        onClose();
      }}
      closeOnOverlayClick={!submitting}
      closeOnEscape={!submitting}
      footer={
        <>
          {footerExtra}
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            {cancelLabel}
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="modal-form"
            loading={submitting}
            disabled={submitting || submitDisabled}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id="modal-form" onSubmit={handleSubmit} className="space-y-4">
        {children}
      </form>
    </Modal>
  );
};

export default FormModal;

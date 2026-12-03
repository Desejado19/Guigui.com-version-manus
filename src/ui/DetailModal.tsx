import React from 'react';
import { Modal } from './Modal';

export interface DetailModalProps extends React.ComponentProps<typeof Modal> {}

export const DetailModal: React.FC<DetailModalProps> = (props) => {
  return <Modal size="lg" {...props} />;
};

export default DetailModal;

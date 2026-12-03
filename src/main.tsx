import {StrictMode} from 'react';
import './utils/csrf';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ModalProvider } from './ui/ModalContext';
import { ToastProvider } from './ui/ToastContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <ModalProvider>
        <App />
      </ModalProvider>
    </ToastProvider>
  </StrictMode>,
);

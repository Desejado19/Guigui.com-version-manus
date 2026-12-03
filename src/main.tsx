import {StrictMode} from 'react';
import './utils/csrf';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ModalProvider } from './ui/ModalContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ModalProvider>
      <App />
    </ModalProvider>
  </StrictMode>,
);

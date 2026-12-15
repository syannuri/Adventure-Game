import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { installFullHeight } from './systems/fullHeight';
import { installAutoFullscreen } from './systems/fullscreen';

installFullHeight();
installAutoFullscreen();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

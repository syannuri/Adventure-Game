import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { CrashScreen } from './components/ui/CrashScreen';
import './styles.css';
import { installFullHeight } from './systems/fullHeight';
import { installAutoFullscreen } from './systems/fullscreen';

installFullHeight();
installAutoFullscreen();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
  </StrictMode>,
);

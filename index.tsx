import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ConfirmDialogProvider } from './components/ConfirmDialog';
import { LanAccessGate } from './components/LanAccessGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { restoreRememberedNaiKey } from './services/naiKeyStorage';
import { restoreAppearancePreferences } from './services/appearancePreferences';
import { restoreFloatingControlSize } from './services/floatingControls';
import { initThemeLight } from './services/themeDetails';
import { initScrollActivity } from './services/scrollActivity';
import { restoreUpdateDrafts } from './services/appUpdate';
import { installVitePreloadErrorRecovery } from './services/chunkReload';
import { installDesktopShell } from './services/desktopShell';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

installVitePreloadErrorRecovery();
restoreAppearancePreferences();
restoreFloatingControlSize();
initThemeLight();
initScrollActivity();
restoreUpdateDrafts();
// 系统明暗变化由 App.tsx 中的监听器统一管理并负责卸载清理，避免双监听重复覆盖。
restoreRememberedNaiKey();
installDesktopShell();
const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <LanAccessGate>
        <ConfirmDialogProvider>
          <App />
        </ConfirmDialogProvider>
      </LanAccessGate>
    </ErrorBoundary>
  </React.StrictMode>
);

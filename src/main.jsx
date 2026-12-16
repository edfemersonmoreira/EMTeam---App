import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import ErrorBoundary from './ErrorBoundary'
import { DialogoProvider } from './Dialogo'
import './styles.css'
import { aplicarTema, temaSalvo } from './tema'
import { registrarServiceWorker } from './offline'
import { iniciarFila } from './filaOffline'
import './marca.css'
import './series.css'
import './ui.css'
import './admin.css'
aplicarTema(temaSalvo())
registrarServiceWorker()
iniciarFila()
createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <DialogoProvider>
      <App />
    </DialogoProvider>
  </ErrorBoundary>
)

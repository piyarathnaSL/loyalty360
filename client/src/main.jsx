import { MotionConfig } from 'framer-motion';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import Backdrop from './components/Backdrop.jsx';
import { IconDefs } from './components/Icon.jsx';
import Intro from './components/Intro.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { ConfirmProvider } from './components/Confirm.jsx';
import Interactions from './fx/Interactions.jsx';
import SmoothScroll from './fx/SmoothScroll.jsx';
import './styles.css';
import './fx/fx.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Backdrop />
        <AuthProvider>
          <ToastProvider>
            <ConfirmProvider>
              <App />
            </ConfirmProvider>
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
      <Intro />
      <IconDefs />
      <SmoothScroll />
      <Interactions />
    </MotionConfig>
  </React.StrictMode>,
);

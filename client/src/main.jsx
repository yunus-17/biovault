import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import BiovaultPreloader from './components/common/BiovaultPreloader.jsx';
import { router } from './routes/router.jsx';
import { initiateBackendWakeUp } from './services/wakeUpService.js';
import './styles/index.css';

// Trigger non-blocking backend warming as soon as client bundle executes
initiateBackendWakeUp();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BiovaultPreloader />
    <RouterProvider router={router} />
  </React.StrictMode>,
);

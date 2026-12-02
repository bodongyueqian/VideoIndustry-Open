import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import DesktopTitleBar from './components/DesktopTitleBar';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <DesktopTitleBar><App /></DesktopTitleBar>
  </React.StrictMode>
);


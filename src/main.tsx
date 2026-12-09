import React from 'react';import InstallApp from './InstallApp';import {createRoot} from 'react-dom/client';import Dashboard from './App';import './styles.css';createRoot(document.getElementById('root')!).render(<React.StrictMode><Dashboard/><InstallApp/></React.StrictMode>);


if('serviceWorker' in navigator && location.protocol==='https:')window.addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});});

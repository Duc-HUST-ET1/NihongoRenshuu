import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { LessonCatalogProvider } from './lessonCatalog';
import './styles/global.css';
import './styles/redesign.css';

createRoot(document.getElementById('root')!).render(<React.StrictMode><BrowserRouter><LessonCatalogProvider><App /></LessonCatalogProvider></BrowserRouter></React.StrictMode>);

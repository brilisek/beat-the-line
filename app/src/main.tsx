import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme/base.css';
import './components/components.css';
import './pages/styleguide.css';
import { StyleGuide } from './pages/StyleGuide';

createRoot(document.getElementById('root')!).render(<StrictMode><StyleGuide /></StrictMode>);

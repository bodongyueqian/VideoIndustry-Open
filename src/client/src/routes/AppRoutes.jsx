import { BrowserRouter, HashRouter, Routes, Route } from 'react-router-dom';
import Project from '../pages/Project';

export default function AppRoutes() {
  const Router = window.location.protocol === 'file:' ? HashRouter : BrowserRouter;
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Project />} />
        <Route path="/project" element={<Project />} />
      </Routes>
    </Router>
  );
}

import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Status from './pages/Status.jsx';

// Each new page gets its own route here as we build it.
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Status />} />
      </Routes>
    </BrowserRouter>
  );
}

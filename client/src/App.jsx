import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, RequireUser } from './lib/auth.jsx';
import Status from './pages/Status.jsx';
import SignIn from './pages/auth/SignIn.jsx';
import JoinLandlord from './pages/auth/JoinLandlord.jsx';
import LandlordHome from './pages/landlord/LandlordHome.jsx';

// Each new page gets its own route here as we build it.
export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* the front page comes later; for now it opens the landlord side */}
          <Route path="/" element={<Navigate to="/landlord" replace />} />
          <Route path="/setup" element={<Status />} />

          {/* signing in and creating accounts */}
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/landlord/join" element={<JoinLandlord />} />

          {/* landlord pages (signed-in landlords only) */}
          <Route path="/landlord" element={<RequireUser role="landlord"><LandlordHome /></RequireUser>} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

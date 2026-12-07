import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, RequireUser } from './lib/auth.jsx';
import { ToastProvider } from './lib/toast.jsx';
import { ThemeProvider } from './lib/theme.jsx';
import Status from './pages/Status.jsx';
import SignIn from './pages/auth/SignIn.jsx';
import JoinLandlord from './pages/auth/JoinLandlord.jsx';
import LandlordLayout from './layouts/LandlordLayout.jsx';
import LandlordHome from './pages/landlord/LandlordHome.jsx';
import MyRooms from './pages/landlord/MyRooms.jsx';
import AddRoom from './pages/landlord/AddRoom.jsx';
import RoomPage from './pages/landlord/RoomPage.jsx';
import Account from './pages/landlord/Account.jsx';
import ComingNext from './pages/ComingNext.jsx';

// Each new page gets its own route here as we build it.
export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              {/* the front page comes later; for now it opens the landlord side */}
              <Route path="/" element={<Navigate to="/landlord" replace />} />
              <Route path="/setup" element={<Status />} />

              {/* signing in and creating accounts */}
              <Route path="/sign-in" element={<SignIn />} />
              <Route path="/landlord/join" element={<JoinLandlord />} />

              {/* landlord pages (signed-in landlords only), inside the landlord menu */}
              <Route
                path="/landlord"
                element={
                  <RequireUser role="landlord">
                    <LandlordLayout />
                  </RequireUser>
                }
              >
                <Route index element={<LandlordHome />} />
                {/* a room's own page opens over My rooms */}
                <Route path="rooms" element={<MyRooms />}>
                  <Route path=":id" element={<RoomPage />} />
                </Route>
                <Route path="rooms/new" element={<AddRoom />} />
                <Route path="rooms/:id/edit" element={<AddRoom />} />
                <Route path="rooms/:id/boost" element={<ComingNext title="Boost this room" />} />
                <Route path="tenants" element={<ComingNext title="Tenants" />} />
                <Route path="account" element={<Account />} />
                <Route path="verify" element={<ComingNext title="Verify your identity" />} />
                <Route path="help" element={<ComingNext title="Help chat" />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

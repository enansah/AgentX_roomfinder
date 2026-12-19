import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Outlet, useLocation } from 'react-router-dom';
import { AuthProvider, RequireUser, useAuth, hasRole } from './lib/auth.jsx';
import { ToastProvider } from './lib/toast.jsx';
import { ThemeProvider } from './lib/theme.jsx';
import { LiveProvider } from './lib/realtime.jsx';
import Status from './pages/Status.jsx';
import Welcome from './pages/Welcome.jsx';
import FindRooms from './pages/rooms/FindRooms.jsx';
import TenantRoom from './pages/rooms/TenantRoom.jsx';
import SignIn from './pages/auth/SignIn.jsx';
import JoinLandlord from './pages/auth/JoinLandlord.jsx';
import LandlordLayout from './layouts/LandlordLayout.jsx';
import LandlordHome from './pages/landlord/LandlordHome.jsx';
import BoostRoom from './pages/landlord/BoostRoom.jsx';
import Plan from './pages/landlord/Plan.jsx';
import MyRooms from './pages/landlord/MyRooms.jsx';
import AddRoom from './pages/landlord/AddRoom.jsx';
import RoomPage from './pages/landlord/RoomPage.jsx';
import Account from './pages/landlord/Account.jsx';
import Verify from './pages/landlord/Verify.jsx';
import Tenants from './pages/landlord/Tenants.jsx';
import AddTenant from './pages/landlord/AddTenant.jsx';
import TenantView from './pages/landlord/TenantView.jsx';
import RentHelp from './pages/help/RentHelp.jsx';
import MyRent from './pages/tenant/MyRent.jsx';
import Saved from './pages/tenant/Saved.jsx';
import ChatsPage from './pages/chat/ChatsPage.jsx';
import HostelWelcome from './pages/hostels/HostelWelcome.jsx';
import ListHostel from './pages/hostels/ListHostel.jsx';
import HostelSignIn from './pages/hostels/HostelSignIn.jsx';
import HostelJoin from './pages/hostels/HostelJoin.jsx';
import StudentDash from './pages/hostels/StudentDash.jsx';
import HostelPage from './pages/hostels/HostelPage.jsx';
import HostelApprove from './pages/hostels/HostelApprove.jsx';
import HostelFind from './pages/hostels/HostelFind.jsx';
import HostelDash from './pages/hostels/HostelDash.jsx';
import StaffSite from './pages/staff/StaffSite.jsx';
import Partners from './pages/partners/Partners.jsx';
import JoinCode from './pages/partners/JoinCode.jsx';
import InfoPage from './pages/InfoPage.jsx';
import { usePullRefresh } from './lib/pullRefresh.jsx';
import { onStaffHost, STAFF_URL, onPartnersHost, PARTNERS_URL, mainUrl } from './lib/site.js';

// the map and Saved: inside the menu for signed-in tenants, full screen for everyone else
function MenuIfTenant() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user && hasRole(user, 'tenant') ? <LandlordLayout /> : <Outlet />;
}

// A hostel's page opened from Find a hostel comes up as a pop-up over it: the page behind stays as it was
function HostelPop() {
  const bg = useLocation().state?.bg;
  return bg ? (
    <Routes>
      <Route path="/h/:slug" element={<HostelPage pop />} />
    </Routes>
  ) : null;
}
// the pages; while a pop-up is open they keep showing the page it was opened from.
// Pulling down at the top of a page opens it again with fresh data (the key changes).
function Pages({ children }) {
  const loc = useLocation();
  const [n, ptr] = usePullRefresh(loc.pathname);
  return (
    <>
      {ptr}
      <Routes key={n} location={loc.state?.bg || loc}>
        {children}
      </Routes>
    </>
  );
}

// /staff on the main address once the staff site has its own (VITE_STAFF_URL): go there, keeping the page asked for
function ToStaff() {
  const loc = useLocation();
  useEffect(() => window.location.replace(STAFF_URL + loc.pathname.replace(/^\/staff/, '') + loc.search), [loc]);
  return null;
}
// /partners on the main address once the Partners site has its own (VITE_PARTNERS_URL): go there, keeping the tab asked for
function ToPartners() {
  const loc = useLocation();
  useEffect(() => window.location.replace(PARTNERS_URL + loc.pathname.replace(/^\/partners/, '') + loc.search), [loc]);
  return null;
}
// a page that isn't part of the staff or Partners site, opened on that site's address: the main site has it
function ToMain() {
  const loc = useLocation();
  useEffect(() => window.location.replace(mainUrl() + loc.pathname + loc.search), [loc]);
  return null;
}

// Each new page gets its own route here as we build it.
export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            {/* inside the router, so the call window's pay sheet can change pages */}
            <LiveProvider>
              <Pages>
                {/* the staff address (staff.myagentxrent.com, or staff.localhost while developing) has only the staff site */}
                {onStaffHost && <Route path="/:view?" element={<StaffSite />} />}
                {onStaffHost && <Route path="*" element={<ToMain />} />}
                {/* the partners address (partners.myagentxrent.com, or partners.localhost while developing) has only the Partners site */}
                {onPartnersHost && <Route path="/:tab?" element={<Partners />} />}
                {onPartnersHost && <Route path="*" element={<ToMain />} />}
                {!onStaffHost && !onPartnersHost && (
                  <>
                    {/* front page (and /join, which opens Join here on it) */}
                    <Route path="/" element={<Welcome />} />
                    <Route path="/join" element={<Welcome join />} />

                    {/* AGENTX Hostels: its front page, List my hostel, manager sign-in and the dashboard */}
                    <Route path="/hostels" element={<HostelWelcome />} />
                    <Route path="/hostels/list" element={<ListHostel />} />
                    <Route path="/hostels/find" element={<HostelFind />} />
                    <Route path="/hostels/sign-in" element={<HostelSignIn />} />
                    <Route path="/hostels/join" element={<HostelJoin />} />
                    <Route path="/hostels/approve/:token" element={<HostelApprove />} />
                    <Route path="/hostels/student" element={<StudentDash />} />
                    <Route path="/hostel" element={<HostelDash />} />
                    <Route path="/h/:slug" element={<HostelPage />} />

                    {/* AGENTX staff site: here until it has its own address (VITE_STAFF_URL), then this sends people there */}
                    <Route path="/staff/:view?" element={STAFF_URL ? <ToStaff /> : <StaffSite />} />
                    {/* Partners site for marketers: here until it has its own address (VITE_PARTNERS_URL), then this sends people there */}
                    <Route path="/partners/:tab?" element={PARTNERS_URL ? <ToPartners /> : <Partners />} />
                    {/* About, FAQ, Terms, Privacy, Refunds and Contact: open to everyone, linked from the front pages' footer */}
                    {['about', 'faq', 'terms', 'privacy', 'refunds', 'contact'].map((p) => (
                      <Route key={p} path={'/' + p} element={<InfoPage page={p} />} />
                    ))}

                    {/* a marketer's join link (always on the main site) */}
                    <Route path="/join/:code" element={<JoinCode />} />

                    {/* Find a room and Saved (open to everyone); a room's page opens over the map */}
                    <Route element={<MenuIfTenant />}>
                      <Route path="/rooms" element={<FindRooms />}>
                        <Route path=":id" element={<TenantRoom />} />
                      </Route>
                      <Route path="/saved" element={<Saved />} />
                    </Route>

                    {/* tenant pages (signed-in tenants only), inside the tenant menu */}
                    <Route
                      element={
                        <RequireUser role="tenant">
                          <LandlordLayout />
                        </RequireUser>
                      }
                    >
                      <Route path="/rent" element={<MyRent />} />
                      <Route path="/account" element={<Account />} />
                      <Route path="/help" element={<RentHelp />} />
                    </Route>
                    {/* a chat about a room (renters and landlords), inside their menu */}
                    <Route
                      element={
                        <RequireUser>
                          <LandlordLayout />
                        </RequireUser>
                      }
                    >
                      <Route path="/chats/:id?" element={<ChatsPage />} />
                    </Route>
                    <Route path="/setup" element={<Status />} />

                    {/* signing in and creating accounts */}
                    <Route path="/sign-in" element={<SignIn />} />
                    <Route path="/landlord/join" element={<JoinLandlord />} />

                    {/* Ghana Card and face check (landlords and tenants), full screen like creating an account */}
                    <Route
                      path="/landlord/verify"
                      element={
                        <RequireUser>
                          <Verify />
                        </RequireUser>
                      }
                    />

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
                        <Route path=":id/boost" element={<BoostRoom />} />
                      </Route>
                      <Route path="rooms/new" element={<AddRoom />} />
                      <Route path="rooms/:id/edit" element={<AddRoom />} />
                      {/* Add tenant and a tenant's own page open over My tenants */}
                      <Route path="tenants" element={<Tenants />}>
                        <Route path="new" element={<AddTenant />} />
                        <Route path=":id" element={<TenantView />} />
                      </Route>
                      <Route path="account" element={<Account />} />
                      <Route path="plan" element={<Plan />} />
                      <Route path="help" element={<RentHelp />} />
                    </Route>
                  </>
                )}
              </Pages>
              <HostelPop />
            </LiveProvider>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

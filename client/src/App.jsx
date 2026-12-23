import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Outlet, useLocation } from 'react-router-dom';
import { AuthProvider, RequireUser, useAuth, hasRole } from './lib/auth.jsx';
import { ToastProvider } from './lib/toast.jsx';
import InstallCard from './components/InstallCard.jsx';
import { useTopColour } from './lib/topColour.js';
import { ThemeProvider } from './lib/theme.jsx';
import { LiveProvider } from './lib/realtime.jsx';
import { lazyPage, prefetch, whenIdle } from './lib/lazyPage.js';
import { NotFound, Oops } from './components/Oops.jsx';

// Every page loads as its own part when it is first opened (code splitting); a small spinner shows meanwhile
const LOAD = {
  Status: () => import('./pages/Status.jsx'),
  Welcome: () => import('./pages/Welcome.jsx'),
  FindRooms: () => import('./pages/rooms/FindRooms.jsx'),
  TenantRoom: () => import('./pages/rooms/TenantRoom.jsx'),
  SignIn: () => import('./pages/auth/SignIn.jsx'),
  JoinLandlord: () => import('./pages/auth/JoinLandlord.jsx'),
  LandlordLayout: () => import('./layouts/LandlordLayout.jsx'),
  LandlordHome: () => import('./pages/landlord/LandlordHome.jsx'),
  BoostRoom: () => import('./pages/landlord/BoostRoom.jsx'),
  Plan: () => import('./pages/landlord/Plan.jsx'),
  MyRooms: () => import('./pages/landlord/MyRooms.jsx'),
  AddRoom: () => import('./pages/landlord/AddRoom.jsx'),
  RoomPage: () => import('./pages/landlord/RoomPage.jsx'),
  Account: () => import('./pages/landlord/Account.jsx'),
  Verify: () => import('./pages/landlord/Verify.jsx'),
  Tenants: () => import('./pages/landlord/Tenants.jsx'),
  AddTenant: () => import('./pages/landlord/AddTenant.jsx'),
  TenantView: () => import('./pages/landlord/TenantView.jsx'),
  RentHelp: () => import('./pages/help/RentHelp.jsx'),
  MyRent: () => import('./pages/tenant/MyRent.jsx'),
  Repairs: () => import('./pages/tenant/Repairs.jsx'),
  LandlordRepairs: () => import('./pages/landlord/LandlordRepairs.jsx'),
  Saved: () => import('./pages/tenant/Saved.jsx'),
  ChatsPage: () => import('./pages/chat/ChatsPage.jsx'),
  HostelWelcome: () => import('./pages/hostels/HostelWelcome.jsx'),
  ListHostel: () => import('./pages/hostels/ListHostel.jsx'),
  HostelSignIn: () => import('./pages/hostels/HostelSignIn.jsx'),
  HostelJoin: () => import('./pages/hostels/HostelJoin.jsx'),
  StudentDash: () => import('./pages/hostels/StudentDash.jsx'),
  HostelPage: () => import('./pages/hostels/HostelPage.jsx'),
  HostelApprove: () => import('./pages/hostels/HostelApprove.jsx'),
  HostelFind: () => import('./pages/hostels/HostelFind.jsx'),
  NearSchool: () => import('./pages/hostels/NearSchool.jsx'),
  HostelDash: () => import('./pages/hostels/HostelDash.jsx'),
  HsMessages: () => import('./pages/hostels/HsMessages.jsx'),
  StaffSite: () => import('./pages/staff/StaffSite.jsx'),
  Partners: () => import('./pages/partners/Partners.jsx'),
  JoinCode: () => import('./pages/partners/JoinCode.jsx'),
  InfoPage: () => import('./pages/InfoPage.jsx'),
  ReceiptCheck: () => import('./pages/ReceiptCheck.jsx'),
  HouseLink: () => import('./pages/HouseLink.jsx'),
};
// between pages: the pull-to-refresh dots going round, the same in every area; the welcome pages also get the orange X in the middle
function PageWait({ x }) {
  return (
    <div className="pg-wait" aria-hidden="true">
      <svg viewBox="0 0 40 40">
        <g className="pg-dots">
          {DOTS.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="2.6" style={{ '--i': i }} />
          ))}
        </g>
        {x && <path className="pg-x" d="M16 15l8 10M24 15l-8 10" />}
      </svg>
    </div>
  );
}
const page = (load, x) => {
  const Lazy = lazy(lazyPage(load));
  return function Page(props) {
    return (
      <Suspense fallback={<PageWait x={x} />}>
        <Lazy {...props} />
      </Suspense>
    );
  };
};
const Status = page(LOAD.Status);
const Welcome = page(LOAD.Welcome, true);
const FindRooms = page(LOAD.FindRooms);
const TenantRoom = page(LOAD.TenantRoom);
const SignIn = page(LOAD.SignIn);
const JoinLandlord = page(LOAD.JoinLandlord);
const LandlordLayout = page(LOAD.LandlordLayout);
const LandlordHome = page(LOAD.LandlordHome);
const BoostRoom = page(LOAD.BoostRoom);
const Plan = page(LOAD.Plan);
const MyRooms = page(LOAD.MyRooms);
const AddRoom = page(LOAD.AddRoom);
const RoomPage = page(LOAD.RoomPage);
const Account = page(LOAD.Account);
const Verify = page(LOAD.Verify);
const Tenants = page(LOAD.Tenants);
const AddTenant = page(LOAD.AddTenant);
const TenantView = page(LOAD.TenantView);
const RentHelp = page(LOAD.RentHelp);
const MyRent = page(LOAD.MyRent);
const Repairs = page(LOAD.Repairs);
const LandlordRepairs = page(LOAD.LandlordRepairs);
const Saved = page(LOAD.Saved);
const ChatsPage = page(LOAD.ChatsPage);
const HostelWelcome = page(LOAD.HostelWelcome, true);
const ListHostel = page(LOAD.ListHostel);
const HostelSignIn = page(LOAD.HostelSignIn);
const HostelJoin = page(LOAD.HostelJoin);
const StudentDash = page(LOAD.StudentDash);
const HostelPage = page(LOAD.HostelPage);
const HostelApprove = page(LOAD.HostelApprove);
const HostelFind = page(LOAD.HostelFind);
const NearSchool = page(LOAD.NearSchool);
const HostelDash = page(LOAD.HostelDash);
const HsMessages = page(LOAD.HsMessages);
const StaffSite = page(LOAD.StaffSite);
const Partners = page(LOAD.Partners);
const JoinCode = page(LOAD.JoinCode);
const InfoPage = page(LOAD.InfoPage);
const ReceiptCheck = page(LOAD.ReceiptCheck);
const HouseLink = page(LOAD.HouseLink);

// fetch a page's part as soon as a link to it is pointed at or touched, so it opens at once
const AHEAD = [
  ['/rooms', [LOAD.FindRooms, LOAD.TenantRoom]],
  ['/saved', [LOAD.Saved]],
  ['/sign-in', [LOAD.SignIn]],
  ['/landlord/join', [LOAD.JoinLandlord]],
  ['/landlord', [LOAD.LandlordLayout, LOAD.LandlordHome]],
  ['/hostels/find', [LOAD.HostelFind, LOAD.HostelPage]],
  ['/hostels/near/', [LOAD.NearSchool]],
  ['/hostels/list', [LOAD.ListHostel]],
  ['/hostels/sign-in', [LOAD.HostelSignIn]],
  ['/hostels/join', [LOAD.HostelJoin]],
  ['/hostels', [LOAD.HostelWelcome]],
  ['/h/', [LOAD.HostelPage]],
  ['/chats', [LOAD.LandlordLayout, LOAD.ChatsPage]],
  ['/rent', [LOAD.LandlordLayout, LOAD.MyRent]],
  ['/partners', [LOAD.Partners]],
  ['/staff', [LOAD.StaffSite]],
];
for (const p of ['/about', '/faq', '/terms', '/privacy', '/refunds', '/contact']) AHEAD.push([p, [LOAD.InfoPage]]);
function aheadFor(path) {
  const hit = AHEAD.find(([p]) => path === p || path.startsWith(p.endsWith('/') ? p : p + '/'));
  hit?.[1].forEach(prefetch);
}
if (typeof window !== 'undefined') {
  const onPoint = (e) => {
    const a = e.target.closest?.('a[href]');
    if (a && a.origin === window.location.origin) aheadFor(a.pathname);
  };
  window.addEventListener('pointerover', onPoint, { passive: true });
  window.addEventListener('touchstart', onPoint, { passive: true });
  // when the page is quiet: the pages people usually open next from where they are
  whenIdle(() => {
    const here = window.location.pathname;
    if (here === '/' || here === '/join') [LOAD.FindRooms, LOAD.TenantRoom, LOAD.SignIn].forEach(prefetch);
    else if (here === '/hostels') [LOAD.HostelFind, LOAD.HostelPage].forEach(prefetch);
    else if (here.startsWith('/rooms')) [LOAD.TenantRoom, LOAD.SignIn].forEach(prefetch);
  });
}

import { usePullRefresh, DOTS } from './lib/pullRefresh.jsx';
import { onStaffHost, STAFF_URL, onPartnersHost, PARTNERS_URL, mainUrl } from './lib/site.js';

// the map and Saved: inside the menu for signed-in tenants, full screen for everyone else
function MenuIfTenant() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user && hasRole(user, 'tenant') ? <LandlordLayout /> : <Outlet />;
}

// A hostel's page opened from Find a hostel comes up as a pop-up over it: the page behind stays as it was
// the phone's top bar matches the top of each page (lib/topColour.js)
function TopColour() {
  useTopColour();
  return null;
}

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
      {/* a page that breaks shows "Something went wrong"; opening another page tries again */}
      <Oops resetKey={loc.pathname}>
        <Routes key={n} location={loc.state?.bg || loc}>
          {children}
        </Routes>
      </Oops>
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
                    <Route path="/hostels/near/:school" element={<NearSchool />} />
                    <Route path="/hostels/sign-in" element={<HostelSignIn />} />
                    <Route path="/hostels/join" element={<HostelJoin />} />
                    <Route path="/hostels/approve/:token" element={<HostelApprove />} />
                    <Route path="/hostels/student" element={<StudentDash />} />
                    <Route path="/hostel" element={<HostelDash />} />
                    <Route path="/hostel/messages/:cid?" element={<HsMessages />} />
                    <Route path="/h/:slug" element={<HostelPage />} />

                    {/* AGENTX staff site: here until it has its own address (VITE_STAFF_URL), then this sends people there */}
                    <Route path="/staff/:view?" element={STAFF_URL ? <ToStaff /> : <StaffSite />} />
                    {/* Partners site for marketers: here until it has its own address (VITE_PARTNERS_URL), then this sends people there */}
                    <Route path="/partners/:tab?" element={PARTNERS_URL ? <ToPartners /> : <Partners />} />
                    {/* About, FAQ, Terms, Privacy, Refunds and Contact: open to everyone, linked from the front pages' footer */}
                    {['about', 'faq', 'terms', 'privacy', 'refunds', 'contact'].map((p) => (
                      <Route key={p} path={'/' + p} element={<InfoPage page={p} />} />
                    ))}
                    {/* the receipt check a rent receipt's QR code opens: open to everyone */}
                    <Route path="/check/:ref/:code" element={<ReceiptCheck />} />
                    {/* the link for someone at a room, to add its location and photos: no account needed */}
                    <Route path="/house/:token" element={<HouseLink />} />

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
                      <Route path="/repairs" element={<Repairs />} />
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
                      <Route path="repairs" element={<LandlordRepairs />} />
                      <Route path="help" element={<RentHelp />} />
                    </Route>
                    {/* any other address: "This page isn't on AGENTX" */}
                    <Route path="*" element={<NotFound />} />
                  </>
                )}
              </Pages>
              <HostelPop />
              <InstallCard />
              <TopColour />
            </LiveProvider>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { Oops } from './components/Oops.jsx';
import { startErrorBuzz } from './lib/errorBuzz.js';
import { startCascade } from './lib/cascade.js';
import { startToTop } from './lib/toTop.js';
import { startPopLayers } from './lib/popLayers.js';
import { startApp } from './lib/push.js';
import { startSentry } from './lib/sentry.js';
import './styles.css';
import './pages/status.css';
import './pages/auth/auth.css';
import './layouts/landlord.css';
import './pages/landlord/roomform.css';
import './pages/landlord/room.css';
import './pages/landlord/account.css';
import './pages/landlord/tenants.css';
import './pages/landlord/home.css';
import './pages/landlord/plan.css';
import './components/appearance.css';
import './pages/welcome.css';
import './pages/rooms/find.css';
import './pages/tenant/tenant.css';
import './pages/help/help.css';
import './pages/chat/chat.css';
// dark mode goes last so it wins over the light styles
import './dark.css';

// error tracking (only when VITE_SENTRY_DSN is set)
startSentry();
// errors buzz the phone and scroll into view
startErrorBuzz();
// cards come into place one after another
startCascade();
// any page or panel scrolled well down gets a Back to top button
startToTop();
startPopLayers();
startApp(); // phone alerts and Add to Home screen

// Start the React app inside <div id="root"> in index.html
createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* last safety net: anything outside the pages that breaks also shows "Something went wrong" */}
    <Oops>
      <App />
    </Oops>
  </StrictMode>,
);

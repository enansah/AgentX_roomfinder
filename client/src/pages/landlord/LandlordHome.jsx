import { useNavigate } from 'react-router-dom';
import Logo from '../../components/Logo.jsx';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { typePhone } from '../../lib/phone.js';

// Landlord landing page. For now it only greets the landlord; "My rooms" is the next page we build.
export default function LandlordHome() {
  const { user, signOut } = useAuth();
  const nav = useNavigate();

  const out = async () => {
    await signOut();
    nav('/sign-in', { replace: true });
  };

  return (
    <main className="st-page">
      <div className="card st-card">
        <Logo />
        <h1>Hello, {user.name.split(' ')[0]}</h1>
        <p className="st-note">You're signed in as a landlord ({typePhone(user.phone)}). Your rooms will show here.</p>
        <button className="btn sec" onClick={out}>
          <Icon name="logout" size={18} /> Sign out
        </button>
      </div>
    </main>
  );
}

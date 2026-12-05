import { Link } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../lib/auth.jsx';

// Landlord Home. A greeting for now; the full Home page is built in a later step.
export default function LandlordHome() {
  const { user } = useAuth();

  return (
    <div className="page-in">
      <div className="hero">
        <div className="hero-top">
          <span className="hero-ic">
            <Icon name="home" size={26} />
          </span>
          <div>
            <h1>Hello, {user.name.split(' ')[0]}</h1>
            <p>Your Home page comes in a later step. Your rooms are ready now.</p>
          </div>
        </div>
        <Link to="/landlord/rooms" className="btn block">
          <Icon name="door" /> Go to My rooms
        </Link>
      </div>
    </div>
  );
}

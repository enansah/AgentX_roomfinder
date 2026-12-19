import { Link } from 'react-router-dom';

// The links at the bottom of the front pages and the info pages: About, FAQ, the policies and Contact
export const SITE_LINKS = [
  ['/about', 'About'],
  ['/faq', 'FAQ'],
  ['/terms', 'Terms'],
  ['/privacy', 'Privacy'],
  ['/refunds', 'Refunds'],
  ['/contact', 'Contact'],
];

// the Terms and Privacy links open the tab for this kind of account (who: 'renter', 'landlord', 'student', 'manager' or 'marketer')
export const legalTo = (to, who) => (who && (to === '/terms' || to === '/privacy') ? to + '?for=' + who : to);

export default function SiteFooter({ className = '', who = '' }) {
  return (
    <nav className={'sfoot ' + className} aria-label="About AGENTX">
      {SITE_LINKS.map(([to, label]) => (
        <Link key={to} to={legalTo(to, who)}>
          {label}
        </Link>
      ))}
      <small>© {new Date().getFullYear()} AGENTX</small>
    </nav>
  );
}

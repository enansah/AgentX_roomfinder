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

export default function SiteFooter({ className = '' }) {
  return (
    <nav className={'sfoot ' + className} aria-label="About AGENTX">
      {SITE_LINKS.map(([to, label]) => (
        <Link key={to} to={to}>
          {label}
        </Link>
      ))}
      <small>© {new Date().getFullYear()} AGENTX</small>
    </nav>
  );
}

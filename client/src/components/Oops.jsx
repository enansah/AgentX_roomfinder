import { Component } from 'react';
import Logo from './Logo.jsx';
import Icon from './Icon.jsx';
import { reportError } from '../lib/sentry.js';

// One centred card for "page not found" and "something went wrong": logo, icon, words and buttons
function OopsCard({ icon, title, text, children }) {
  return (
    <main className="oops">
      <a className="oops-logo" href="/" aria-label="AGENTX home">
        <Logo />
      </a>
      <div className="card oops-card">
        <span className="oops-ic">
          <Icon name={icon} size={28} />
        </span>
        <h1>{title}</h1>
        <p>{text}</p>
        <div className="oops-btns">{children}</div>
      </div>
    </main>
  );
}

// A wrong or old address: say so, with a way home (and Back when there is somewhere to go back to)
export function NotFound() {
  return (
    <OopsCard icon="search" title="This page isn't on AGENTX" text="The link may be old, or the address was typed wrong.">
      <a className="btn pri block" href="/">
        Go to the home page
      </a>
      {window.history.length > 1 && (
        <button className="btn sec block" onClick={() => window.history.back()}>
          Go back
        </button>
      )}
    </OopsCard>
  );
}

// When a page breaks while drawing: "Something went wrong" with Reload, instead of a blank white screen.
// resetKey: the page's address; moving to another page tries again
export class Oops extends Component {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch(err) {
    reportError(err);
  }

  componentDidUpdate(prev) {
    if (this.state.broken && prev.resetKey !== this.props.resetKey) this.setState({ broken: false });
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <OopsCard icon="info" title="Something went wrong" text="This page hit a problem. Reloading usually fixes it.">
        <button className="btn pri block" onClick={() => window.location.reload()}>
          Reload
        </button>
        <a className="btn sec block" href="/">
          Go to the home page
        </a>
      </OopsCard>
    );
  }
}

import { Link } from 'react-router-dom';
import Logo from './Logo.jsx';
import Icon from './Icon.jsx';
import Arcs from './Arcs.jsx';
import { useIconPop } from '../lib/iconPop.js';
import { useBack } from '../lib/back.js';

// Shared frame for the sign-in and create-account steps:
// teal header with title and progress, a step list on big screens, the form, and the buttons
// onStep(i): finished steps in the list become buttons that go back to them (canStep(i) can lock some)
export default function AuthCard({
  title,
  stepLabel,
  progress,
  segs = 0, // how many steps the flow has: the bar shows one part per step (done and current ones filled)
  filled = 0, // how many of those parts are filled
  steps,
  current,
  icon,
  error,
  children,
  onBack,
  nextLabel,
  onNext,
  busy,
  nextDisabled,
  footer,
  noNext,
  closeTo = '/',
  onStep,
  canStep = () => true,
  dots = false, // true: the old moving teal with dots on big screens; now every page uses the phone band's teal
  glow = true, // a soft teal glow at the bottom of the page (every sign-in and sign-up page); dots: the faint dot pattern on the teal page on big screens
}) {
  const popRef = useIconPop(title + '|' + stepLabel, false); // each step's pieces come in one after another
  // the phone's Back button does what the Back button does on each step that has one (a new history step per step)
  useBack(() => onBack?.(), onBack ? title + '|' + stepLabel : false);
  return (
    // tablets and PCs: the band becomes the page's header bar (auth-steps also shows the step list as a card)
    <main className={'auth-page' + (steps ? ' auth-steps' : ' auth-solo') + (glow ? ' auth-glow' : '') + (dots ? '' : ' auth-nodots')}>
      <form
        className="auth-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && !nextDisabled) onNext();
        }}
      >
        {/* step list, shown on tablets and PCs */}
        {steps && (
          <aside className="auth-side">
            <Logo />
            <b className="auth-side-t">Rent with confidence</b>
            <p>Every landlord and tenant on AGENTX is checked with a Ghana Card.</p>
            <ol>
              {steps.map((s, i) => (
                <li key={s} className={i < current ? 'done' : i === current ? 'on' : ''}>
                  <span>{i < current ? <Icon name="check" size={14} /> : i + 1}</span>
                  {s}
                  {onStep && i < current && !busy && canStep(i) && (
                    <button type="button" className="auth-jump" onClick={() => onStep(i)} aria-label={'Go back to ' + s} title={'Go back to ' + s} />
                  )}
                </li>
              ))}
            </ol>
          </aside>
        )}

        <div className="auth-main">
          {/* header band */}
          <header className="auth-band">
            <Arcs />
            <div className="auth-band-top">
              <Logo />
              <Link to={closeTo} className="auth-x" aria-label="Close">
                <Icon name="close" />
              </Link>
            </div>
            <h1>{title}</h1>
            <small>{stepLabel}</small>
            {segs ? (
              <span className="auth-bar auth-segs" role="img" aria-label={stepLabel}>
                {Array.from({ length: segs }, (_, i) => (
                  <i key={i} className={i < filled ? 'on' : ''} />
                ))}
              </span>
            ) : (
              <span className="auth-bar">
                <i style={{ width: progress + '%' }} />
              </span>
            )}
          </header>

          {/* the step's own fields */}
          <div className="auth-body" ref={popRef}>
            {icon && (
              <span className="auth-ic">
                <Icon name={icon} size={26} />
              </span>
            )}
            {children}
            {error && (
              <p className="auth-err" role="alert">
                {error}
              </p>
            )}
          </div>

          {/* buttons */}
          <footer className="auth-foot">
            {footer}
            {!noNext && (
              <div className="auth-btns">
                {onBack && (
                  <button type="button" className="btn sec" onClick={onBack}>
                    <Icon name="back" size={18} /> Back
                  </button>
                )}
                <button type="submit" className="btn" disabled={busy || nextDisabled}>
                  {busy ? 'Please wait…' : nextLabel}
                </button>
              </div>
            )}
          </footer>
        </div>
      </form>
    </main>
  );
}

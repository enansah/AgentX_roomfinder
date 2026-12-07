import { useRef, useState } from 'react';

// Swipe through photos, with dots underneath that show which one you're on (tap a dot to jump to it).
// captions (optional): a label per photo, shown as "Room · 1/4" in the corner.
export default function PhotoSlider({ urls, captions, className = '' }) {
  const strip = useRef(null);
  const [at, setAt] = useState(0);

  // work out which photo is showing after a swipe
  const onScroll = (e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth));
  const go = (i, e) => {
    e.stopPropagation();
    strip.current.scrollTo({ left: i * strip.current.clientWidth, behavior: 'smooth' });
  };

  return (
    <span className={'ax-sl ' + className}>
      <span className="ax-slide" ref={strip} onScroll={onScroll}>
        {urls.map((u, i) =>
          captions ? (
            <figure key={u} className="ax-fig">
              <img src={u} alt={`${captions[i]} photo`} />
              <figcaption>
                {captions[i]} · {i + 1}/{urls.length}
              </figcaption>
            </figure>
          ) : (
            <img key={u} src={u} alt={`Room photo ${i + 1} of ${urls.length}`} />
          ),
        )}
      </span>
      {urls.length > 1 && (
        <span className="ax-dots">
          {urls.map((u, i) => (
            <span key={u} className={'ax-dot' + (i === at ? ' on' : '')} role="button" tabIndex={0} aria-label={`Show photo ${i + 1}`} onClick={(e) => go(i, e)} />
          ))}
        </span>
      )}
    </span>
  );
}

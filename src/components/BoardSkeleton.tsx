import Link from 'next/link';

// While a board loads: the real banner, frame and three columns, with blank cards whose pins drop in one by one.
// The real board then takes its place without the page jumping.
const BLANKS = [3, 2, 1];   // blank cards per column

export function BoardSkeleton({error}: {error?: string}) {
  let n = 0;
  return (
    <main className="board-page" aria-busy={!error}>
      <header className="topbar">
        <Link href="/" className="brand">Corkboard</Link>
        <span className="skeleton-ink on-wood" />
        <span className="spacer" />
        {/* The same buttons as the real banner, greyed out, so the banner is the same height and wraps the same way. */}
        <span className="skeleton-buttons" aria-hidden>
          <span className="avatars"><span className="avatar" /></span>
          <button disabled tabIndex={-1}>My cards</button><button disabled tabIndex={-1}>Team</button><button disabled tabIndex={-1}>Activity</button>
        </span>
      </header>
      <div className="progress-tape"><span className="tape-strip" /></div>
      {error ? <p role="alert" className="notice board-notice">{error}</p> : <p role="status" className="sr-only">Loading board…</p>}
      <div className="board-body">
        <div className="lanes">
          {BLANKS.map((count, col) => (
            <section key={col} className="lane" data-tone={['start', 'mid', 'end'][col]} aria-hidden>
              <header className="lane-head"><span className="skeleton-ink" /></header>
              <ol className="cards">
                {Array.from({length: count}, () => n++).map(i => (
                  <li key={i} className="card blank" style={{'--i': i, '--tilt': `${[-1, 0.8, -0.4, 1.2, -0.9, 0.5][i]}deg`} as React.CSSProperties}>
                    <span className="skeleton-ink" />
                    <span className="skeleton-ink short" />
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

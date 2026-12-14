import Link from 'next/link';

// While a board loads: the real banner, frame and three columns, with blank cards whose pins drop in one by one.
// The real board then takes its place without the page jumping.
export const BLANKS = [3, 2, 1];   // blank cards per column
const TILTS = [-1, 0.8, -0.4, 1.2, -0.9, 0.5];
// The tilt of a blank card, so the real board can start each card from where its blank was.
export const blankTilt = (col: number, index: number) => TILTS[BLANKS.slice(0, col).reduce((a, b) => a + b, 0) + index] ?? 0;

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
      <div className="progress-tape"><span className="tape-strip" /><span className="tape-label" style={{visibility: 'hidden'}}>00 of 00 done</span></div>
      {error ? <p role="alert" className="notice board-notice">{error}</p> : <p role="status" className="sr-only">Loading board…</p>}
      <div className="board-body">
        <div className="lanes">
          {BLANKS.map((count, col) => (
            <section key={col} className="lane" data-tone={['start', 'mid', 'end'][col]} aria-hidden>
              <header className="lane-head"><span className="skeleton-ink" /></header>
              <ol className="cards">
                {Array.from({length: count}, (_, k) => [n++, k]).map(([i, k]) => <BlankCard key={i} i={i} tilt={blankTilt(col, k)} />)}
              </ol>
            </section>
          ))}
          {/* "+ New column" as on the real board, so the last divider shows too. */}
          <div className="add-lane" aria-hidden><input readOnly tabIndex={-1} placeholder="+ New column" /></div>
        </div>
      </div>
    </main>
  );
}

export function BlankCard({i, tilt, leaving = false}: {i: number; tilt: number; leaving?: boolean}) {
  return (
    <li className={`card blank${leaving ? ' leaving' : ''}`} aria-hidden style={{'--i': i, '--tilt': `${tilt}deg`} as React.CSSProperties}>
      <span className="skeleton-ink" />
      <span className="skeleton-ink short" />
    </li>
  );
}

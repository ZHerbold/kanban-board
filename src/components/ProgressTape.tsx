// Progress, corkboard style: a strip of masking tape colored in with green highlighter as cards reach Done.
export function ProgressTape({done, total, small = false}: {done: number; total: number; small?: boolean}) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className={`progress-tape${small ? ' small' : ''}`} role="progressbar" aria-label="Progress"
      aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={`${done} of ${total} cards done`}>
      <span className="tape-strip"><span className="highlight" style={{width: `${pct}%`}} /></span>
      <span className="tape-label" aria-hidden>{done} of {total} done</span>
    </div>
  );
}

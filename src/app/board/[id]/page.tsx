import {Suspense} from 'react';
import BoardView from './board-view';

// useParams() reads the URL, so Next 16 needs a Suspense fallback for the prerendered shell.
export default function BoardPage() {
  return (
    <Suspense fallback={<main className="page"><p className="muted">Loading board…</p></main>}>
      <BoardView />
    </Suspense>
  );
}

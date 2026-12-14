import {Suspense} from 'react';
import BoardView from './board-view';
import {BoardSkeleton} from '@/components/BoardSkeleton';

// useParams() reads the URL, so Next 16 needs a Suspense fallback for the prerendered shell.
export default function BoardPage() {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <BoardView />
    </Suspense>
  );
}

import React from 'react';
import {
  Skeleton,
  SkeletonText,
  SkeletonAvatar,
  SkeletonImage,
  SkeletonButton,
  SkeletonCard,
  SkeletonTable,
  SkeletonList,
  SkeletonForm,
  SkeletonDashboard,
} from '../ui';

export const SkeletonTestHarness: React.FC = () => (
  <div className="fixed bottom-4 right-4 z-[1200] max-h-[60vh] overflow-auto rounded-xl border border-slate-200 bg-white p-3 shadow-lg w-80" data-testid="skeleton-harness">
    <Skeleton height="1rem" width="60%" className="mb-2" />
    <SkeletonText lines={2} className="mb-2" />
    <div className="flex gap-2 mb-2">
      <SkeletonAvatar size={32} />
      <SkeletonButton width="5rem" />
    </div>
    <SkeletonImage height="4rem" className="mb-2" />
    <SkeletonCard lines={2} withImage className="mb-2" />
    <SkeletonTable rows={2} columns={3} className="mb-2" />
    <SkeletonList items={2} className="mb-2" />
    <SkeletonForm fields={2} className="mb-2" />
    <SkeletonDashboard kpis={2} tableRows={2} />
  </div>
);

export default SkeletonTestHarness;

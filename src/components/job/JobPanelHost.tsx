'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { OriginKey } from '@/lib/origins';
import { JobPanel } from './JobPanel';

/**
 * One job panel per page, opened from anywhere on it.
 *
 * The billing desk and the schedule each wrap themselves in a provider; a row,
 * a board header or a crew card then calls `openJob(id)` and the panel slides
 * in without the caller holding any of its state. `useJobPanel()` is null
 * outside a provider, so a component shared with a page that has no panel
 * (the project's own schedule tab, say) simply doesn't offer the button.
 */
interface JobPanelApi {
  openJob: (projectId: number) => void;
  /** Where the page is, carried onto every link out of the panel. */
  from: OriginKey;
}

const Ctx = createContext<JobPanelApi | null>(null);

export function useJobPanel(): JobPanelApi | null {
  return useContext(Ctx);
}

export function JobPanelProvider({
  from,
  children,
}: {
  from: OriginKey;
  children: React.ReactNode;
}) {
  const [projectId, setProjectId] = useState<number | null>(null);
  const openJob = useCallback((id: number) => setProjectId(id), []);
  const close = useCallback(() => setProjectId(null), []);
  const api = useMemo(() => ({ openJob, from }), [openJob, from]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <JobPanel projectId={projectId} from={from} onClose={close} />
    </Ctx.Provider>
  );
}

/**
 * A small "Details" control for wherever a job is listed. Renders nothing
 * outside a provider.
 */
export function JobDetailsButton({
  projectId,
  label = 'Details',
  className = 'btn-ghost rounded-md px-2 py-1 text-xs font-semibold text-brand-green-dark',
  title = 'See this job without leaving the page',
}: {
  projectId: number;
  label?: string;
  className?: string;
  title?: string;
}) {
  const panel = useJobPanel();
  if (!panel) return null;
  return (
    <button
      type="button"
      className={className}
      title={title}
      onClick={(e) => {
        // The row or card behind it usually toggles on click too.
        e.stopPropagation();
        panel.openJob(projectId);
      }}
    >
      {label}
    </button>
  );
}

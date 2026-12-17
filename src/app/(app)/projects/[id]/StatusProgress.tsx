'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { ProjectStatus } from '@/lib/types';
import { setProjectStatusAction, setProjectProgressAction } from '@/app/actions/projects';
import { ProgressBar } from '@/components/ui';

const STATUSES: { key: ProjectStatus; label: string }[] = [
  { key: 'not_started', label: 'Not Started' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'completed', label: 'Completed' },
];

/**
 * Status and progress on one line: the three statuses as a segmented control,
 * the percent beside them with its bar. Both save on their own — there is no
 * form here to submit.
 */
export function StatusProgress({
  id,
  status,
  progress,
}: {
  id: number;
  status: ProjectStatus;
  progress: number;
}) {
  const [pending, start] = useTransition();
  const [localProgress, setLocalProgress] = useState(progress);
  const router = useRouter();

  function changeStatus(s: ProjectStatus) {
    start(async () => {
      await setProjectStatusAction(id, s);
      router.refresh();
    });
  }

  function clamp(v: number) {
    if (Number.isNaN(v)) return 0;
    return Math.max(0, Math.min(100, Math.round(v)));
  }

  function commitProgress(v: number) {
    const next = clamp(v);
    setLocalProgress(next);
    start(async () => {
      await setProjectProgressAction(id, next);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
      <div className="segmented" role="group" aria-label="Job status">
        {STATUSES.map((s) => (
          <button
            key={s.key}
            type="button"
            disabled={pending}
            onClick={() => changeStatus(s.key)}
            // Completing a job completes its schedule with it, which is a big
            // enough thing to happen to say before it does.
            title={
              s.key === 'completed'
                ? 'Marks the job complete and every phase on its schedule with it'
                : undefined
            }
            className={`segment ${status === s.key ? 'segment-on' : ''}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-3">
        <input
          type="number"
          min={0}
          max={100}
          step={1}
          value={localProgress}
          disabled={pending}
          onChange={(e) => setLocalProgress(clamp(Number(e.target.value)))}
          onBlur={(e) => commitProgress(Number(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitProgress(Number((e.target as HTMLInputElement).value));
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="input w-20 py-1.5"
          aria-label="Percent of job complete"
        />
        <span className="text-sm text-brand-gray">%</span>
        <div className="min-w-[6rem] flex-1">
          <ProgressBar value={localProgress} />
        </div>
      </div>
    </div>
  );
}

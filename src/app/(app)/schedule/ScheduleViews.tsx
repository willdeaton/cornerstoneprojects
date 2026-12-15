'use client';

import { useEffect, useState } from 'react';
import { readListFilters, writeListFilters } from '@/lib/list-state';
import type { CrewNote, ScheduleTaskRow, SiteDay, WarehouseDay } from '@/lib/types';
import { ScheduleBoard, type BoardProject } from './ScheduleBoard';
import { CrewWeek, type SiteOption } from './CrewWeek';
import { ScheduleSaveBar } from './ScheduleSaveBar';
import { useScheduleDraft } from './useScheduleDraft';
import { useScheduleLive } from '@/components/useScheduleLive';
import type { DraftJob } from './PublishModal';
import type { SubOption, WorkerOption } from './TaskModal';
import type { PublishedInfo } from './PublishBar';
import { JobPanelProvider } from '@/components/job/JobPanelHost';

type View = 'timeline' | 'crew';

const VIEWS: { id: View; label: string; hint: string }[] = [
  {
    id: 'timeline',
    label: 'Job Timeline',
    hint: 'Plan the work: how long each phase runs and how many people it takes',
  },
  {
    id: 'crew',
    label: 'Crew Week',
    hint: 'Staff that work: one or two weeks at a time, who is on which job and phase each day, and when they start',
  },
];

/**
 * The two halves of scheduling, over one load of the same rows — and the draft
 * both of them edit.
 *
 * The timeline plans WORK — durations, dependencies, and the headcount each
 * phase needs. The crew week staffs it — the actual people, a day at a time,
 * plus the start times and notes they'll read. Both derive their dates from
 * schedule-math, so switching never shows two different answers.
 *
 * The draft is held here rather than in either view, so an edit made on the
 * timeline is already there when you switch to the crew week, and one Save
 * writes the lot. Nothing either view does emails anybody: only the Publish
 * button on the bar above them does that.
 *
 * Finished jobs ride along in the same rows so that paging back to a week that
 * has already been worked shows what actually ran. Both views draw them back a
 * shade and keep them out of every count of work still to plan or staff, and
 * both let them be corrected — a record of what ran and who was on site can
 * turn out to be wrong, and reopening a whole job to fix a date is worse — with
 * a confirmation on every change.
 */
export function ScheduleViews({
  tasks,
  warehouse,
  sites,
  siteOptions = [],
  projects,
  workers,
  subs,
  holidays,
  holidayLabels = {},
  published,
  crewNotes = [],
  changeCounts,
  canUnpublish,
  drafts,
  finishedProjects = [],
  focusProjectId = null,
}: {
  tasks: ScheduleTaskRow[];
  /** Who is in the warehouse on which day — the crew week's standing card. */
  warehouse: WarehouseDay[];
  /** Days somebody is at a site with no job behind it — the visit card. */
  sites: SiteDay[];
  /** The hospitals and customers that card can be pointed at. */
  siteOptions?: SiteOption[];
  /**
   * Every live job, so the timeline can list the unplanned ones too, plus the
   * finished ones with work in the loaded history.
   */
  projects: BoardProject[];
  workers: WorkerOption[];
  subs: SubOption[];
  holidays: string[];
  /** What each blocked day was blocked for, keyed by day. */
  holidayLabels?: Record<string, string | null>;
  published: Record<number, PublishedInfo>;
  /**
   * The notes written on each job for whoever works it, so a job card opened
   * from the crew week can show them beside the day being looked at.
   */
  crewNotes?: CrewNote[];
  /** Logged schedule changes per job id. */
  changeCounts: Record<number, number>;
  canUnpublish: boolean;
  /** Jobs whose schedule has moved since the crew was last sent it. */
  drafts: DraftJob[];
  /**
   * Finished jobs whose work is in `tasks` — loaded so a previous week reads
   * true. Drawn back in both views and correctable in both, behind a
   * confirmation.
   */
  finishedProjects?: number[];
  /** A job to open on (`/schedule?job=`): the timeline, narrowed to it. */
  focusProjectId?: number | null;
}) {
  const [view, setView] = useState<View>('timeline');

  // Which view was open comes back after a trip to a job and back — unless the
  // page was opened on a job, in which case the deep link wins.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    if (focusProjectId == null) {
      const saved = readListFilters<{ view: View }>('schedule:views');
      if (saved?.view === 'timeline' || saved?.view === 'crew') setView(saved.view);
    }
    setRestored(true);
  }, [focusProjectId]);
  useEffect(() => {
    if (restored) writeListFilters('schedule:views', { view });
  }, [restored, view]);
  const draft = useScheduleDraft(tasks, holidays, warehouse, sites);
  // Somebody else saving reaches this board without anybody reloading it. Held
  // off while this board is mid-save, so the two don't cross; pending edits
  // survive the re-read either way, because the draft is replayed over
  // whatever rows come back.
  useScheduleLive({ paused: draft.saving });

  return (
    // Either view can open a job in the side panel — the board from a job's
    // header, the crew week from a card — so the provider sits over both.
    <JobPanelProvider from="schedule">
    <div className="space-y-4">
      <ScheduleSaveBar draft={draft} drafts={drafts} holidays={holidays} canPublish />

      <div className="flex overflow-hidden rounded-lg border border-black/10">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            onClick={() => setView(v.id)}
            title={v.hint}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              view === v.id ? 'bg-brand-green font-semibold text-brand-ink' : 'text-brand-gray hover:bg-black/5'
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {view === 'timeline' ? (
        <ScheduleBoard
          tasks={draft.tasks}
          projects={projects}
          subs={subs}
          holidays={holidays}
          published={published}
          changeCounts={changeCounts}
          canUnpublish={canUnpublish}
          draft={draft}
          finishedProjects={finishedProjects}
          focusProjectId={focusProjectId}
        />
      ) : (
        <CrewWeek
          tasks={draft.tasks}
          warehouse={draft.warehouse}
          sites={draft.sites}
          siteOptions={siteOptions}
          workers={workers}
          subs={subs}
          holidays={holidays}
          holidayLabels={holidayLabels}
          published={published}
          crewNotes={crewNotes}
          draft={draft}
          finishedProjects={finishedProjects}
          focusProjectId={focusProjectId}
        />
      )}
    </div>
    </JobPanelProvider>
  );
}

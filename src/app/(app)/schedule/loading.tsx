/** The schedule's shape while its rows load. */
export default function ScheduleLoading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="mb-6 h-16 border-b border-surface-line" />
      <div className="card h-12 animate-pulse bg-surface-sunken/60" />
      <div className="card mt-4 h-[28rem] animate-pulse bg-surface-sunken/60" />
    </div>
  );
}

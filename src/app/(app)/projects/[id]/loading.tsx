/**
 * Shown in a tab's place while it loads, under the job header the layout has
 * already drawn — so switching tabs reads as the page changing, not blanking.
 */
export default function ProjectTabLoading() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3" aria-busy="true" aria-live="polite">
      <div className="space-y-6 lg:col-span-2">
        <div className="card h-40 animate-pulse bg-surface-sunken/60" />
        <div className="card h-56 animate-pulse bg-surface-sunken/60" />
      </div>
      <div className="space-y-6">
        <div className="card h-48 animate-pulse bg-surface-sunken/60" />
      </div>
    </div>
  );
}

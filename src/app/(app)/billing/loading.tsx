/** The desk's shape while its rows load. */
export default function BillingLoading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="mb-6 h-16 border-b border-surface-line" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="card h-24 animate-pulse bg-surface-sunken/60" />
        ))}
      </div>
      <div className="card mt-10 h-72 animate-pulse bg-surface-sunken/60" />
    </div>
  );
}

/** Shown at once inside the workspace (sidebar and top bar stay) while a page that was not preloaded loads. */
export default function Loading() {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <span className="sr-only">Loading the page…</span>
      {/* The top bar keeps running while this placeholder is shown. */}
      <div className="nav-progress loading" aria-hidden="true"><i /></div>
      <div className="sk h" />
      <div className="tiles"><div className="sk tile" /><div className="sk tile" /><div className="sk tile" /><div className="sk tile" /></div>
      <div className="sk big" />
    </div>
  );
}

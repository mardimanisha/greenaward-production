/* eslint-disable @next/next/no-img-element -- static export, small SVG logo */
/** `label` says what is loading. */
export function Loader({ label = 'Loading the page' }: { label?: string }) {
  return (
    <div className="boot" role="status" aria-live="polite">
      <div className="boot-inner">
        <img src="/brand/green-award-logo.svg" alt="" width={78} height={56} />
        <span className="spinner" aria-hidden="true" />
        <span className="small muted">{label}…</span>
      </div>
    </div>
  );
}

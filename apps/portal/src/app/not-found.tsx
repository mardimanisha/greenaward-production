import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="boot">
      <div className="notice" style={{ display: 'grid', gap: 10, justifyItems: 'start' }}>
        <b>Page not found</b>
        <span>This page does not exist.</span>
        <Link className="btn primary" href="/sign-in/">Go to sign in</Link>
      </div>
    </div>
  );
}

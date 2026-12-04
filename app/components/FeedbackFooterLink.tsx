'use client';

import { usePagePath } from '@/lib/use-page-path';

// The footer's "Feedback" link (owner's brief, 2 Nov 2026): /feedback?from=<the current path>, so the message says
// which page the reader was on. On the feedback page itself it links to /feedback with no page.
export default function FeedbackFooterLink({ style, className }: { style?: React.CSSProperties; className?: string }) {
  const path = usePagePath(); // the page's own path, never '/index' (T1-HL)
  // ENTRY 1050: the link itself is plain /feedback, so Google no longer collects a /feedback?from=<page> address for every
  // page; the page is added at the click (the browser follows the address as it is when the click is handled).
  const from = path && path !== '/feedback' && path.length <= 200 ? path : '';
  return (
    <a
      href="/feedback"
      rel="nofollow"
      style={style}
      className={className}
      onClick={(e) => { if (from) e.currentTarget.href = `/feedback?from=${encodeURIComponent(from)}`; }}
    >
      Feedback
    </a>
  );
}

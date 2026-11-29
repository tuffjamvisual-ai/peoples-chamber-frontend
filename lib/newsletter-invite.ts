// The newsletter's two invitation emails (Cowork ENTRY 863, owner approved wording, 29 Nov 2026,
// audit/newsletter-863/OWNER-APPROVED-WORDING.md): the confirmation sent on sign up, and the one off reminder to people
// who signed up but never confirmed. Same double opt in: the button is the subscriber's own confirm link, and the
// unsubscribe line stays at the foot. The words are the owner's; change them only with his approval.
import { LOGO_URL } from './newsletter-template';

export type InviteKind = 'confirm' | 'remind';
export type InviteEmail = { subject: string; text: string; html: string };

const ACCENT = '#7a1612';
const INK = '#14100d';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const WORDS: Record<InviteKind, { subject: string; before: string[]; after: string[] }> = {
  confirm: {
    subject: 'One click to get opengovt Weekly',
    before: [
      'Thanks for signing up.',
      'Every Sunday morning we send one short email: the week’s investigations, the documents others missed, and the public bodies that still owe answers.',
    ],
    after: [
      'Free, no adverts, and you can unsubscribe in one click from any issue.',
      'If you didn’t sign up, ignore this email and you won’t be added.',
    ],
  },
  remind: {
    subject: 'Still want opengovt Weekly?',
    before: [
      'You asked to receive opengovt Weekly but didn’t confirm, so we haven’t sent you anything.',
      'If you’d still like it, one click is all it takes:',
    ],
    after: ['If not, ignore this and we won’t email you again.'],
  },
};

export function inviteEmail(kind: InviteKind, confirmUrl: string, unsubscribeUrl: string): InviteEmail {
  const w = WORDS[kind];
  const p = (t: string) => `<p style="margin:0 0 14px">${esc(t)}</p>`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:${INK};max-width:560px">
  <p align="center" style="margin:0 0 22px;text-align:center"><img src="${LOGO_URL}" width="225" height="72" alt="opengovt" style="display:block;margin:0 auto;border:0;width:225px;height:72px"></p>
  ${w.before.map(p).join('\n  ')}
  <p style="margin:18px 0 22px"><a href="${esc(confirmUrl)}" style="display:inline-block;background:${ACCENT};color:#ffffff;padding:14px 24px;font-size:17px;text-decoration:none;font-weight:bold;border-radius:4px">Confirm my subscription</a></p>
  ${w.after.map(p).join('\n  ')}
  <p style="margin:18px 0 0">John Sanders<br>opengovt</p>
  <p style="margin:24px 0 0;color:${INK};font-size:14px">Unsubscribe at any time: <a href="${esc(unsubscribeUrl)}" style="color:${ACCENT}">${esc(unsubscribeUrl)}</a></p>
</div>`;
  const text =
    `${w.before.join('\n\n')}\n\n` +
    `Confirm my subscription: ${confirmUrl}\n\n` +
    `${w.after.join('\n\n')}\n\n` +
    `John Sanders\nopengovt\n\n` +
    `Unsubscribe at any time: ${unsubscribeUrl}\n`;
  return { subject: w.subject, text, html };
}

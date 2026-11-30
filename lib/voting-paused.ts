// ENTRY 888 (owner, 30 Nov 2026): ALL public votes on bills are suspended. THE ONE SWITCH: set VOTING_PAUSED to false, push, and re-save
// the homepage and the bill pages that show a vote box (optd resave.sh), and voting is back. While it is true: /api/vote refuses every new
// vote with this message (no error page), the homepage vote card shows the banner and no 'cast your vote' button, and every bill page shows
// the message in place of the Aye and No boxes. Existing votes and totals are untouched and still shown.
export const VOTING_PAUSED = true;

export const VOTING_PAUSED_TEXT =
  'Voting is paused while we carry out essential works. A senior official assures us this is "entirely routine and in no way an admission of anything". Back soon.';

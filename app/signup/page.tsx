import { redirect } from 'next/navigation';

import { noVercelSave } from '@/lib/vercel-no-save';
// /signup is kept as a back-compat path that now redirects to the
// canonical magazine /login page (which has both signup and login modes).
export default async function SignupPage() {
  await noVercelSave();
  redirect('/login?mode=signup');
}

import { canEdit, configured, currentAccount } from '../../lib/cms';
import { sections } from '../../lib/sections';
import { siteUrl } from '../../lib/urls';
import { LoginForm } from './editor';

export const dynamic = 'force-dynamic';

export default async function Admin() {
  const account = await currentAccount();
  if (!account) return <section className="cms-login"><h1>Editor sign in</h1>
    {configured() ? <LoginForm /> : <p>CMS sign-in is awaiting server configuration.</p>}
  </section>;
  return <><h1>Website content</h1><div className="cms-dashboard">
    {Object.entries(sections).filter(([key]) => canEdit(account, key)).map(([key, label]) => <a href={siteUrl('/admin/' + key)} key={key}>{label} →</a>)}
    {account.role === 'admin' && <a href={siteUrl('/admin/users')}>Users &amp; access →</a>}
  </div></>;
}

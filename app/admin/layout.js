import { canEdit, currentAccount } from '../../lib/cms';
import { sections } from '../../lib/sections';
import { homeHref, siteUrl } from '../../lib/urls';
import { logout } from './actions';
import './admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CMS | IEEE EdSoc Kerala', robots: { index: false, follow: false } };

export default async function AdminLayout({ children }) {
  const account = await currentAccount();
  return <main className="cms cms-v2">
    <header className="cms-header"><a href={siteUrl('/admin')}>EdSoc CMS</a>
      <a href={homeHref}>View website ↗</a>
      {account && <form action={logout}><button className="cms-quiet">Sign out</button></form>}
    </header>
    {account ? <div className="cms-workspace">
      <aside className="cms-sidebar"><p>{account.email}</p><nav aria-label="CMS sections">
        <a href={siteUrl('/admin')}>Overview</a>
        {Object.entries(sections).filter(([key]) => canEdit(account, key)).map(([key, label]) => <a key={key} href={siteUrl('/admin/' + key)}>{label}</a>)}
        {account.role === 'admin' && <a href={siteUrl('/admin/users')}>Users &amp; access</a>}
      </nav></aside>
      <div className="cms-content">{children}</div>
    </div> : children}
  </main>;
}

import { notFound, redirect } from 'next/navigation';
import { adminEmail, currentAccount, listAccounts } from '../../../lib/cms';
import { UsersEditor } from '../editor';

export default async function Users() {
  const account = await currentAccount();
  if (!account) redirect('/admin');
  if (account.role !== 'admin') notFound();
  const users = (await listAccounts()).map(({ email, permissions, enabled, role }) => ({ email, permissions, enabled, role }));
  return <><h1>Users &amp; access</h1><p><strong>{adminEmail()}</strong> · Primary administrator</p>
    <UsersEditor initial={users} currentEmail={account.email} />
  </>;
}

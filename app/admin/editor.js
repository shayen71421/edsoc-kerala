'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { compareEntries } from '../../lib/dates';
import { sections } from '../../lib/sections';
import { siteUrl } from '../../lib/urls';
import { login, publishSection, removeAccount, saveAccount, submitContent, uploadImage, uploadPaperPdf } from './actions';

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  return <form action={action} className="cms-stack">
    <label>Email<input type="email" name="username" autoComplete="username" required /></label>
    <label>Password<input type="password" name="password" autoComplete="current-password" required /></label>
    {state?.error && <p role="alert">{state.error}</p>}
    <button className="cms-primary" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
  </form>;
}

function Input({ label, value, change, type = 'text', step, required, multiline = false }) {
  return <label>{label}{multiline
    ? <textarea required={required} value={value || ''} rows={5} onChange={event => change(event.target.value)} />
    : <input type={type} step={step} required={required} value={value ?? ''} onChange={event => change(event.target.value)} />}</label>;
}

function ImageInput({ section, value, change, label, uploading }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function upload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    setBusy(true);
    uploading?.(1);
    const data = new FormData();
    data.set('image', file);
    try {
      const result = await uploadImage(section, data);
      if (result.url) change(result.url);
      setStatus(result.error || 'Image uploaded.');
    } catch { setStatus('Upload failed. Try again.'); }
    finally {
      setBusy(false);
      uploading?.(-1);
    }
  }
  return <div className="cms-stack">
    <Input label={label + ' URL'} value={value} change={change} />
    <label>Upload {label.toLowerCase()}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={busy} /></label>
    {value && <img className="cms-image-thumb" src={siteUrl(value)} alt="" />}
    <span role="status">{busy ? 'Uploading…' : status}</span>
  </div>;
}

export function HomeEditor({ initial }) {
  const [content, setContent] = useState(initial);
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [preview, setPreview] = useState(0);
  const change = key => value => setContent(current => ({ ...current, [key]: value }));
  async function save(publish) {
    setPending(true);
    try {
      const result = await submitContent(content, publish);
      if (result.revision) {
        change('revision')(result.revision);
        setPreview(value => value + 1);
      }
      setStatus(result.error || result.success);
    } catch { setStatus('Unable to save. Try again.'); }
    finally { setPending(false); }
  }
  return <div className="cms-home-grid">
    <fieldset className="cms-card cms-stack" disabled={pending}>
      <Input label="Hero title" value={content.headline} change={change('headline')} multiline />
      <Input label="Hero description" value={content.intro} change={change('intro')} multiline />
      <ImageInput section="home" label="Hero image" value={content.heroImage} change={change('heroImage')} uploading={amount => setUploads(value => value + amount)} />
      <Input label="Image description (alt text)" value={content.heroAlt} change={change('heroAlt')} />
      <Input label="About the chapter (Markdown)" value={content.aboutBody} change={change('aboutBody')} multiline />
      <Input label="Vision (Markdown)" value={content.vision} change={change('vision')} multiline />
      <Input label="Mission (Markdown)" value={content.mission} change={change('mission')} multiline />
      <div className="cms-toolbar"><button disabled={uploads > 0} onClick={() => save(false)}>Save draft</button><button className="cms-primary" disabled={uploads > 0} onClick={() => save(true)}>Publish homepage</button></div>
      <p role="status">{status}</p>
    </fieldset>
    <aside className="cms-preview"><div><strong>Saved draft preview</strong><a href={siteUrl('/?preview=draft')}>Open preview ↗</a></div><iframe title="Homepage draft" key={preview} src={siteUrl('/?preview=draft')} /></aside>
  </div>;
}

function LinkFields({ links, change }) {
  return <fieldset className="cms-links cms-stack"><legend>Links (optional)</legend>
    {links.map((link, index) => <div className="cms-link-row" key={index}>
      <Input label="Link title" value={link.label} change={label => change(links.map((item, i) => i === index ? { ...item, label } : item))} />
      <Input label="Link URL" value={link.url} change={url => change(links.map((item, i) => i === index ? { ...item, url } : item))} type="url" />
      <button type="button" onClick={() => change(links.filter((_, i) => i !== index))} aria-label={'Remove link ' + (index + 1)}>Remove</button>
    </div>)}
    <button type="button" onClick={() => change([...links, { label: '', url: '' }])}>Add link</button>
  </fieldset>;
}

function PaperPdf({ value, change, uploading }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function upload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    const data = new FormData();
    data.set('pdf', file);
    setBusy(true);
    uploading(1);
    try {
      const result = await uploadPaperPdf(data);
      if (result.url) change(result.url);
      setStatus(result.error || 'PDF uploaded. Publish to make it public.');
    } catch {
      setStatus('Upload failed. Try again.');
    } finally {
      setBusy(false);
      uploading(-1);
    }
  }
  return <div className="cms-stack">
    <Input label="PDF URL or uploaded file" value={value} change={change} />
    <label>Upload PDF (up to 6 MB)<input type="file" accept=".pdf,application/pdf" disabled={busy} onChange={upload} /></label>
    {value && <a href={siteUrl(value)} target="_blank" rel="noreferrer">Open current PDF ↗</a>}
    <span role="status">{busy ? 'Uploading…' : status}</span>
  </div>;
}

function AwardFields({ entry, change }) {
  const groups = entry.groups || [];
  return <div className="cms-stack">
    <Input label="Award title" value={entry.title} change={change('title')} />
    <Input label="Award description" multiline value={entry.description} change={change('description')} />
    <fieldset className="cms-stack">
      <legend>Award details</legend>
      {groups.map((group, index) => <fieldset className="cms-stack cms-card" key={index}>
        <legend>Subheading {index + 1}</legend>
        <Input label="Subheading text" value={group.heading} change={heading => change('groups')(groups.map((item, i) => i === index ? { ...item, heading } : item))} />
        <Input label="Bullet points (one per line)" multiline value={group.points.join('\n')}
          change={value => change('groups')(groups.map((item, i) => i === index ? { ...item, points: value.split('\n') } : item))} />
        <button type="button" onClick={() => change('groups')(groups.filter((_, i) => i !== index))}>Remove subheading</button>
      </fieldset>)}
      <button type="button" onClick={() => change('groups')([...groups, { heading: '', points: [] }])}>Add subheading</button>
    </fieldset>
    <label className="cms-check"><input type="checkbox" checked={entry.nominationEnabled === true}
      onChange={event => change('nominationEnabled')(event.target.checked)} /> Enable nomination button</label>
    <Input label="Nomination button text" value={entry.nominationLabel} change={change('nominationLabel')} />
    <Input label="Nomination URL" value={entry.nominationUrl} change={change('nominationUrl')} type="url" />
  </div>;
}

function EntryFields({ section, entry, change, related, uploading }) {
  if (section === 'awards') return <AwardFields entry={entry} change={change} />;
  if (section === 'award-winners') return <div className="cms-stack">
    <Input label="Winner name or team" value={entry.title} change={change('title')} />
    <Input label="Award name" value={entry.award} change={change('award')} />
    <Input label="Award year" type="number" value={entry.year} change={change('year')} />
    <Input label="Winner details" multiline value={entry.description} change={change('description')} />
    <ImageInput section={section} label="Winner photo" value={entry.image} change={change('image')} uploading={uploading} />
    <Input label="Image description (alt text)" value={entry.alt} change={change('alt')} />
  </div>;


  if (section === 'papers') return <div className="cms-stack">
    <Input label="Paper title" multiline value={entry.title} change={change('title')} />
    <Input label="Abstract" multiline value={entry.abstract} change={change('abstract')} />
    <Input label="Authors (one per line)" multiline value={entry.authors} change={change('authors')} />
    <Input type="date" label="Publication date (if known)" value={entry.date} change={change('date')} />
    {!entry.date && <Input type="number" label="Publication year" value={entry.year} change={change('year')} />}
    <label className="cms-check"><input type="checkbox" checked={entry.featured === true}
      onChange={event => change('featured')(event.target.checked)} /> Featured paper</label>
    {entry.featured && <Input type="number" label="Featured order (optional)" value={entry.order} change={change('order')} />}
    <PaperPdf value={entry.pdf} change={change('pdf')} uploading={uploading} />
  </div>;
  if (section === 'fundings-received') return <div className="cms-stack">
    <Input label="Project name" value={entry.title} change={change('title')} />
    <Input label="Funding year" type="number" value={entry.year} change={change('year')} />
    <Input label="Funding amount (USD)" type="number" step="0.01" value={entry.amount} change={change('amount')} />
  </div>;
  if (section === 'execom') return <div className="cms-stack">
    <Input label="Name" value={entry.title} change={change('title')} />
    <Input label="Position" value={entry.position} change={change('position')} />
    <Input label="Affiliation (optional)" value={entry.affiliation} change={change('affiliation')} />
    <Input type="number" label="Committee year" value={entry.year} change={change('year')} />
    <label>Team<select value={entry.team || ''} onChange={event => change('team')(event.target.value)}>
      <option value="">Choose a team</option>
      <option value="professional">Professional committee</option>
      <option value="student">Student team</option>
    </select></label>
    <ImageInput section={section} label="Portrait" value={entry.image} change={change('image')} uploading={uploading} />
    <Input type="url" label="LinkedIn profile (required for new members)" value={entry.linkedin} change={change('linkedin')} />
    <Input type="url" label="Personal website (optional)" value={entry.website} change={change('website')} />
  </div>;
  const gallery = section === 'gallery';
  return <div className="cms-stack">
    <Input label="Title" value={entry.title} change={change('title')} />
    {section === 'sb-chapters' ? <Input type="date" label="Date formed" value={entry.date} change={change('date')} /> : <>
      {!gallery && <>
        <Input label="Summary" value={entry.description} change={change('description')} multiline />
        <Input label="Details (Markdown)" value={entry.markdown} change={change('markdown')} multiline />
        <Input type="date" label="Date" value={entry.date} change={change('date')} />
        <Input type="number" label="Display order (optional, 1 appears first)" value={entry.order} change={change('order')} />
        <label className="cms-check"><input type="checkbox" checked={entry.featured === true}
          onChange={event => change('featured')(event.target.checked)} /> Featured</label>
      </>}
      <ImageInput section={section} label={gallery ? 'Photo' : section === 'achievements' ? 'Image' : '4:5 poster'} value={gallery ? entry.image : entry.poster} change={change(gallery ? 'image' : 'poster')} uploading={uploading} />
      <Input label="Image description (alt text)" value={gallery ? entry.alt : entry.posterAlt} change={change(gallery ? 'alt' : 'posterAlt')} />
      {gallery ? <label>Related event or achievement<select value={entry.related || ''} onChange={event => change('related')(event.target.value)}>
        <option value="">No related item</option>
        {entry.related && !related.some(item => item.value === entry.related) && <option value={entry.related}>Previously linked item (removed)</option>}
        {related.map(item => <option key={item.value} value={item.value}>{item.title} — {sections[item.section]}</option>)}
      </select></label> : <LinkFields links={entry.links || []} change={change('links')} />}
    </>}
  </div>;
}

const itemNames = { events: 'event', upcoming: 'upcoming event', achievements: 'achievement', 'sb-chapters': 'chapter', gallery: 'photo', awards: 'award', 'award-winners': 'award winner', papers: 'paper', execom: 'committee member', 'fundings-received': 'funding record' };

export function CollectionEditor({ section, initial, related }) {
  const [entries, setEntries] = useState(() => initial.entries.map(entry => {
    if (section === 'papers') return { ...entry, authors: entry.authors.join('\n') };
    if (section === 'fundings-received') return { ...entry, amount: String(entry.amountCents / 100) };
    return entry;
  }));
  const [revision, setRevision] = useState(initial.revision);
  const [pending, setPending] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [newSlugs, setNewSlugs] = useState([]);
  const newEntry = useRef(null);
  const item = itemNames[section];
  useEffect(() => {
    newEntry.current?.querySelector('input, textarea')?.focus();
  }, [newSlugs]);
  const years = [...new Set(entries.map(entry => entry.year).filter(Boolean).map(String))].sort((a, b) => Number(b) - Number(a));
  const selectedYear = years.includes(filterYear) ? filterYear : years[0] || '';
  const shown = section === 'execom'
    ? entries.filter(entry => newSlugs.includes(entry.slug) || String(entry.year) === selectedYear) : entries;
  const ordered = [...shown].sort((left, right) => {
    const a = newSlugs.includes(left.slug);
    const b = newSlugs.includes(right.slug);
    return a || b ? Number(b) - Number(a) : compareEntries(section)(left, right);
  });
  function add() {
    const slug = section + '-' + crypto.randomUUID();
    setEntries(current => [{ slug, title: '', links: [], ...(section === 'awards' && { nominationLabel: 'Nominate' }), ...(section === 'execom' && selectedYear && { year: selectedYear }) }, ...current]);
    setNewSlugs(current => [slug, ...current]);
    setOpen(slug);
  }
  async function publish() {
    setPending(true);
    try {
      const result = await publishSection(section, revision, entries);
      if (result.revision) {
        setRevision(result.revision);
        setNewSlugs([]);
      }
      setStatus(result.error || result.success);
    } catch { setStatus('Unable to publish. Try again.'); }
    finally { setPending(false); }
  }
  return <fieldset className="cms-stack cms-collection" disabled={pending}>
    <div className="cms-toolbar"><button onClick={add}>Add {item}</button><button className="cms-primary" onClick={publish} disabled={uploads > 0}>Publish changes</button></div>
    {section === 'execom' && years.length > 0 && <label>Show committee year<select value={selectedYear} onChange={event => setFilterYear(event.target.value)}>
      {years.map(year => <option key={year} value={year}>{year}</option>)}
    </select></label>}
    <p role="status">{status}</p>
    {!entries.length && <p>No entries yet.</p>}
    {ordered.map(entry => <article className="cms-card cms-stack" key={entry.slug} ref={entry.slug === newSlugs[0] && open === entry.slug ? newEntry : null}>
      <div className="cms-item-head">
        <button type="button" className="cms-item-toggle" aria-expanded={open === entry.slug} onClick={() => setOpen(open === entry.slug ? '' : entry.slug)}>{entry.title || 'New ' + item}{section === 'execom' && entry.year && ' · ' + entry.year + ' · ' + (entry.team === 'student' ? 'Student' : 'Professional')}</button>
        <button type="button" onClick={() => setEntries(current => current.filter(row => row.slug !== entry.slug))}>Remove</button>
      </div>
      {open === entry.slug && <EntryFields section={section} entry={entry} related={related}
        uploading={amount => setUploads(value => value + amount)}
        change={key => value => setEntries(current => current.map(row => row.slug === entry.slug ? { ...row, [key]: value } : row))} />}
    </article>)}
  </fieldset>;
}

function UserFields({ user, create, saved, removed, currentEmail }) {
  const [value, setValue] = useState({ ...user, password: '' });
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const self = user.email === currentEmail;
  const change = (key, input) => setValue(current => ({ ...current, [key]: input }));
  async function save(event) {
    event.preventDefault();
    setPending(true);
    try {
      const result = await saveAccount({ ...value, create });
      setStatus(result.error || result.success);
      if (result.account) {
        setValue(create ? { ...user, password: '' } : { ...result.account, password: '' });
        saved(result.account);
      }
    } catch { setStatus('Unable to save the user. Try again.'); }
    finally { setPending(false); }
  }
  async function remove() {
    setPending(true);
    try {
      const result = await removeAccount(user.email);
      if (result.success) removed(user.email);
      else setStatus(result.error);
    } catch { setStatus('Unable to remove the user. Try again.'); }
    finally { setPending(false); }
  }
  return <form onSubmit={save} className="cms-card cms-stack">
    <h2>{create ? 'Add user' : user.email}</h2>
    {create && <Input type="email" label="Email" required value={value.email} change={email => change('email', email)} />}
    <label>Role<select value={value.role} disabled={pending || self} onChange={event => change('role', event.target.value)}>
      <option value="editor">Editor</option>
      <option value="admin">Administrator</option>
    </select></label>
    <label>{create ? 'Initial password' : 'New password (optional)'}<input type="password" minLength={12} maxLength={128} autoComplete="new-password" value={value.password} onChange={event => change('password', event.target.value)} required={create} /></label>
    {value.role === 'editor' && <fieldset className="cms-permissions"><legend>Sections this editor can edit</legend>
      {Object.entries(sections).map(([section, title]) => <label key={section}><input type="checkbox" checked={value.permissions.includes(section)} onChange={event => change('permissions',
        event.target.checked ? [...value.permissions, section] : value.permissions.filter(item => item !== section)
      )} /> {title}</label>)}
    </fieldset>}
    <label className="cms-check"><input type="checkbox" disabled={pending || self} checked={value.enabled} onChange={event => change('enabled', event.target.checked)} /> Active account</label>
    <div className="cms-toolbar">
      <button className="cms-primary" disabled={pending}>{create ? 'Create user' : 'Save account'}</button>
      {!create && !self && !confirmRemove && <button type="button" disabled={pending} onClick={() => setConfirmRemove(true)}>Remove user</button>}
      {confirmRemove && <>
        <button type="button" disabled={pending} onClick={remove}>Confirm removal</button>
        <button type="button" disabled={pending} onClick={() => setConfirmRemove(false)}>Cancel</button>
      </>}
    </div>
    <p role="status">{status}</p>
  </form>;
}

export function UsersEditor({ initial, currentEmail }) {
  const [users, setUsers] = useState(initial);
  const [notice, setNotice] = useState('');
  function saved(user) {
    setUsers(current => [...current.filter(item => item.email !== user.email), user].sort((a, b) => a.email.localeCompare(b.email)));
  }
  function removed(email) {
    setUsers(current => current.filter(item => item.email !== email));
    setNotice('Removed ' + email + '.');
  }
  return <div className="cms-stack">
    <UserFields user={{email:'', permissions:[], enabled:true, role:'editor'}} create saved={saved} />
    <p role="status">{notice}</p>
    {users.map(user => <UserFields key={user.email} user={user} saved={saved} removed={removed} currentEmail={currentEmail} />)}
  </div>;
}

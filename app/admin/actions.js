'use server';

import execomArchive from '../../lib/execom-archive.json';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import sharp from 'sharp';
import { adminEmail, authenticate, currentAccount, endSession, isEditor, mediaDir, passwordHash, saveContent, updateAccounts } from '../../lib/cms';
import { saveCollection } from '../../lib/collections';
import { validDate } from '../../lib/dates';
import { sections } from '../../lib/sections';
import { paperPdfPath } from '../../lib/urls';
import { withWriteLock } from '../../lib/store';

export async function login(_previous, form) {
  const username = String(form.get('username') ?? '');
  const password = String(form.get('password') ?? '');
  if (username.length > 254 || password.length > 1024 || !await authenticate(username, password)) {
    return { error: 'Sign-in failed. Check your email and password or try again later.' };
  }
  redirect('/admin');
}

export async function logout() {
  await endSession();
  redirect('/admin');
}

function text(value, label, limit, required = true) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (required && !clean) throw new Error(label + ' is required.');
  if (clean.length > limit) throw new Error(label + ' is too long.');
  return clean;
}

function url(value, label) {
  const clean = text(value, label, 2048);
  try {
    const link = new URL(clean);
    if (!['https:', 'http:'].includes(link.protocol) || link.username || link.password) throw new Error();
  } catch { throw new Error(label + ' needs a valid HTTP or HTTPS URL.'); }
  return clean;
}

function image(value, label, section, required = true) {
  const clean = text(value, label, 2048, required);
  if (!clean || /^\/images\/[a-zA-Z0-9_.-]+$/.test(clean)) return clean;
  if (/^\/media\/[a-f0-9-]{36}\.webp$/.test(clean) || new RegExp('^/media/' + section + '-[a-f0-9-]{36}\\.webp$').test(clean)) return clean;
  if (clean.startsWith('/')) throw new Error(label + ' must be uploaded in this section.');
  return url(clean, label);
}

export async function submitContent(input, publish) {
  if (!await isEditor('home')) return { error: 'You do not have access to the homepage editor.' };
  try {
    const revision = await saveContent({
      revision: text(input.revision, 'Revision', 64, false),
      headline: text(input.headline, 'Title', 160),
      intro: text(input.intro, 'Description', 1200),
      aboutBody: text(input.aboutBody, 'About the chapter', 16000, false),
      vision: text(input.vision, 'Vision', 16000, false),
      mission: text(input.mission, 'Mission', 16000, false),
      heroImage: image(input.heroImage, 'Hero image', 'home'),
      heroAlt: text(input.heroAlt, 'Image description', 250)
    }, publish === true);
    return revision ? { revision, success: publish ? 'Homepage published.' : 'Draft saved.' } :
      { error: 'Another editor saved changes. Reload before editing again.' };
  } catch (error) { return { error: error.code ? 'Unable to save the homepage.' : error.message }; }
}

function validateEntries(section, entries) {
  const limit = section === 'execom' ? 1200 : 200;
  if (!Array.isArray(entries) || entries.length > limit) throw new Error('Use up to ' + limit + ' entries per section.');
  const slugs = new Set();
  return entries.map(entry => {
    const slug = text(entry.slug, 'Entry identifier', 90);
    if (!/^[a-z0-9-]+$/.test(slug) || slugs.has(slug) || slug === 'sample-workshop') throw new Error('Invalid or duplicate entry identifier.');
    slugs.add(slug);
    const title = text(entry.title, 'Title', section === 'papers' ? 360 : 160);
    if (section === 'execom') {
      const year = Number(entry.year);
      if (!Number.isInteger(year) || year < 1900 || year > 9999) throw new Error('Enter a valid committee year.');
      const team = entry.team;
      if (team !== 'professional' && team !== 'student') throw new Error('Choose a committee team.');
      const archived = execomArchive.find(member => member.slug === slug && member.title === title);
      const linkedin = text(entry.linkedin, 'LinkedIn profile for ' + title, 2048, !archived || Boolean(archived.linkedin));
      if (linkedin) {
        const profile = new URL(url(linkedin, 'LinkedIn profile for ' + title));
        if (profile.protocol !== 'https:' || !/(^|\.)linkedin\.com$/.test(profile.hostname) || !/^\/in\/[^/]+\/?$/.test(profile.pathname)) {
          throw new Error('Enter a LinkedIn personal profile URL for ' + title + '.');
        }
      }
      const website = text(entry.website, 'Personal website', 2048, false);
      const photo = text(entry.image, 'Portrait', 2048);
      return {
        slug, title, team, year, linkedin,
        position: text(entry.position, 'Position', 200),
        affiliation: text(entry.affiliation, 'Affiliation', 200, false),
        image: /^\/images\/execom\/[a-f0-9]{16}\.webp$/.test(photo) ? photo : image(photo, 'Portrait', section),
        website: website ? url(website, 'Personal website') : ''
      };
    }
    if (section === 'awards') {
      if (!Array.isArray(entry.groups) || entry.groups.length > 40) throw new Error('Use up to 40 subheadings per award.');
      const nominationEnabled = entry.nominationEnabled === true;
      const nominationUrl = text(entry.nominationUrl, 'Nomination URL', 2048, nominationEnabled);
      return {
        slug, title, description: text(entry.description, 'Award description', 8000),
        groups: entry.groups.map(group => {
          if (!Array.isArray(group.points) || group.points.length > 100) throw new Error('Use up to 100 bullet points per subheading.');
          return {
            heading: text(group.heading, 'Subheading', 160),
            points: group.points.map(point => text(point, 'Bullet point', 1200, false)).filter(Boolean)
          };
        }),
        nominationEnabled,
        nominationLabel: text(entry.nominationLabel, 'Nomination button text', 120),
        nominationUrl: nominationUrl ? url(nominationUrl, 'Nomination URL') : ''
      };
    }
    if (section === 'award-winners') {
      const year = Number(entry.year);
      if (!Number.isInteger(year) || year < 1900 || year > 9999) throw new Error('Enter a four-digit award year from 1900 onward.');
      const photo = image(entry.image, 'Winner photo', section, false);
      return {
        slug, title, year, award: text(entry.award, 'Award name', 200),
        description: text(entry.description, 'Winner details', 4000, false),
        image: photo, alt: text(entry.alt, 'Image description', 250, Boolean(photo))
      };
    }
    if (section === 'fundings-received') {
      const year = Number(entry.year);
      const amount = String(entry.amount ?? '').trim();
      const amountCents = Math.round(Number(amount) * 100);
      if (!/^\d{4}$/.test(String(entry.year).trim()) || year < 1900) throw new Error('Enter a four-digit funding year from 1900 onward.');
      if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(amount) || amountCents < 1) throw new Error('Enter a positive USD amount with up to two decimal places.');
      return { slug, title, year, amountCents };
    }
    if (section === 'papers') {
      const authors = text(entry.authors, 'Authors', 3000).split(/\r?\n/).map(name => name.trim()).filter(Boolean);
      const date = text(entry.date, 'Publication date', 10, false);
      const year = date ? Number(date.slice(0, 4)) : Number(entry.year);
      if (date && !validDate(date)) throw new Error('Choose a valid publication date.');
      if (!Number.isInteger(year) || year < 1900 || year > 9999) throw new Error('Enter a valid publication year.');
      const order = entry.order === '' || entry.order == null ? null : Number(entry.order);
      if (order !== null && (!Number.isSafeInteger(order) || order < 1)) throw new Error('Featured order must be a whole number starting at 1.');
      const pdf = text(entry.pdf, 'Paper PDF', 2048);
      return {
        slug, title, authors, abstract: text(entry.abstract, 'Abstract', 12000), date, year,
        order, featured: entry.featured === true, pdf: paperPdfPath.test(pdf) ? pdf : url(pdf, 'Paper PDF')
      };
    }
    if (section === 'sb-chapters') {
      const date = text(entry.date, 'Date formed', 10);
      const parsed = new Date(date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== date) throw new Error('Choose a valid formation date.');
      return { slug, title, date };
    }
    if (section === 'gallery') {
      const related = text(entry.related, 'Related item', 110, false);
      if (related && !/^(events|upcoming|achievements):[a-z0-9-]+$/.test(related)) throw new Error('Choose a valid related item.');
      return { slug, title, related, image: image(entry.image, 'Photo', section), alt: text(entry.alt, 'Image description', 250) };
    }
    if (!Array.isArray(entry.links)) throw new Error('Links must be a list.');
    const poster = image(entry.poster, 'Image', section, false);
    const order = entry.order === '' || entry.order == null ? null : Number(entry.order);
    if (order !== null && (!Number.isSafeInteger(order) || order < 1)) throw new Error('Display order must be a whole number starting at 1.');
    const date = text(entry.date, 'Date', 10, false);
    if (date && !validDate(date)) throw new Error('Choose a valid date.');
    return {
      slug, title, date, order, featured: entry.featured === true, poster, posterTitle: text(entry.posterTitle, "Poster title", 160, false) || title,
      posterAlt: text(entry.posterAlt, 'Image description', 250, Boolean(poster)),
      description: text(entry.description, 'Summary', 500),
      markdown: text(entry.markdown, 'Details', 16000, false),
      period: date ? '' : text(entry.period, 'Legacy date label', 100, false),
      programme: text(entry.programme, 'Programme type', 100, false),
      theme: ['orange', 'light', 'dark'].includes(entry.theme) ? entry.theme : 'dark',
      links: entry.links.map(link => ({ label: text(link.label, 'Link title', 100), url: url(link.url, 'Link URL') }))
    };
  });
}

export async function publishSection(section, revision, entries) {
  if (!Object.hasOwn(sections, section) || section === 'home' || !await isEditor(section)) return { error: 'You do not have access to this section.' };
  try {
    const next = await saveCollection(section, revision, validateEntries(section, entries));
    return next ? { revision: next, success: 'Changes published.' } :
      { error: 'Another editor saved changes. Reload before editing again.' };
  } catch (error) { return { error: error.code ? 'Unable to save this section.' : error.message }; }
}

export async function saveAccount(input) {
  const actor = await currentAccount();
  if (actor?.role !== 'admin') return { error: 'Administrator access is required.' };
  try {
    const email = text(input.email, 'Email', 254).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email === adminEmail()) throw new Error('Enter a valid email distinct from the primary administrator.');
    const password = typeof input.password === 'string' ? input.password : '';
    if (password && (password.length < 12 || password.length > 128)) throw new Error('Use a password between 12 and 128 characters.');
    if (!['admin', 'editor'].includes(input.role)) throw new Error('Choose Administrator or Editor.');
    const role = input.role;
    const permissions = role === 'admin' ? [] : Object.keys(sections).filter(section => Array.isArray(input.permissions) && input.permissions.includes(section));
    const enabled = input.enabled === true;
    if (email === actor.email && (!enabled || role !== 'admin')) throw new Error('Ask another administrator to change your own access.');
    if (enabled && role === 'editor' && !permissions.length) throw new Error('Select at least one section for an active editor.');
    const hash = password ? await passwordHash(password) : null;
    let result;
    await updateAccounts(actor, accounts => {
      const previous = accounts.find(account => account.email === email);
      if (input.create ? previous : !previous) throw new Error(input.create ? 'This account already exists.' : 'This account could not be found.');
      if (!previous && !hash) throw new Error('Set an initial password.');
      result = { email, permissions, enabled, role };
      return [...accounts.filter(account => account.email !== email), {
        ...result, hash: hash || previous.hash, revision: randomUUID()
      }].sort((left, right) => left.email.localeCompare(right.email));
    });
    return { success: 'Account saved.', account: result };
  } catch (error) { return { error: error.code ? 'Unable to save the account.' : error.message }; }
}


export async function removeAccount(value) {
  const actor = await currentAccount();
  if (actor?.role !== 'admin') return { error: 'Administrator access is required.' };
  try {
    const email = text(value, 'Email', 254).toLowerCase();
    if (email === adminEmail() || email === actor.email) throw new Error('You cannot remove this account.');
    await updateAccounts(actor, accounts => {
      if (!accounts.some(account => account.email === email)) throw new Error('This account could not be found.');
      return accounts.filter(account => account.email !== email);
    });
    return { success: 'Account removed.' };
  } catch (error) {
    return { error: error.code ? 'Unable to remove the account.' : error.message };
  }
}

export async function uploadImage(section, form) {
  if (!Object.hasOwn(sections, section) || !await isEditor(section)) return { error: 'You do not have upload access to this section.' };
  const file = form.get('image');
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function' || file.size < 1 || file.size > 6 * 1024 * 1024) {
    return { error: 'Choose an image up to 6 MB.' };
  }
  try {
    const source = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25_000_000 });
    const { format } = await source.metadata();
    if (!['jpeg', 'png', 'webp'].includes(format)) return { error: 'Choose a JPEG, PNG, or WebP image.' };
    const image = await source.rotate().resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toBuffer();
    const name = section + '-' + randomUUID() + '.webp';
    await withWriteLock(async () => {
      await mkdir(mediaDir, { recursive: true, mode: 0o700 });
      await writeFile(path.join(mediaDir, name), image, { flag: 'wx', mode: 0o600 });
    });
    return { url: '/media/' + name };
  } catch {
    return { error: 'The image could not be processed or saved.' };
  }
}

export async function uploadPaperPdf(form) {
  if (!await isEditor('papers')) return { error: 'You do not have upload access to Papers.' };
  const file = form.get('pdf');
  if (!file || typeof file.arrayBuffer !== 'function' || file.size < 8 || file.size > 6 * 1024 * 1024) {
    return { error: 'Choose a PDF up to 6 MB.' };
  }
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.toString('ascii', 0, 5) !== '%PDF-' || !bytes.subarray(-1024).includes('%%EOF')) {
      return { error: 'This file is not a complete PDF.' };
    }
    const name = 'papers-' + randomUUID() + '.pdf';
    await withWriteLock(async () => {
      await mkdir(mediaDir, { recursive: true, mode: 0o700 });
      await writeFile(path.join(mediaDir, name), bytes, { flag: 'wx', mode: 0o600 });
    });
    return { url: '/media/' + name };
  } catch {
    return { error: 'The PDF could not be saved.' };
  }
}

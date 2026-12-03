const formatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });

export function validDate(value) {
  const date = new Date(value);
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(+date) && date.toISOString().slice(0, 10) === value;
}

export function displayDate(entry) {
  return validDate(entry.date) ? formatter.format(new Date(entry.date)) : entry.period;
}

export function compareEntries(section) {
  if (section === 'execom' || section === 'fundings-received') return (a, b) => Number(b.year) - Number(a.year);
  if (section === 'papers') return (a, b) => {
    return Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
      (a.featured && b.featured ? (Number(a.order) || Infinity) - (Number(b.order) || Infinity) : 0) ||
      (b.date || String(b.year || '')).localeCompare(a.date || String(a.year || ''));
  };
  return (a, b) => {
    const aOrder = Number(a.order) || Infinity;
    const bOrder = Number(b.order) || Infinity;
    if (aOrder !== bOrder) return aOrder - bOrder;
    if (!a.date || !b.date) return Number(Boolean(b.date)) - Number(Boolean(a.date));
    return section === 'upcoming' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
  };
}

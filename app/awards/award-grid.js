'use client';

export default function AwardGrid({ children }) {
  function togglePair(event) {
    const summary = event.target.closest('summary');
    if (!summary || !window.matchMedia('(min-width: 561px)').matches) return;

    const card = summary.closest('.aw-card');
    const cards = Array.from(event.currentTarget.children);
    const index = cards.indexOf(card);
    const neighbor = cards[index % 2 === 0 ? index + 1 : index - 1]?.querySelector('details');
    if (!neighbor) return;

    event.preventDefault();
    const details = summary.parentElement;
    const open = !details.open;
    details.open = open;
    neighbor.open = open;
  }

  return <div className="aw-grid" onClick={togglePair}>{children}</div>;
}

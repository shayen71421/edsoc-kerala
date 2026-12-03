'use client';

export function ScrollDots({ label, count, active, select, paused, togglePause }) {
  if (count < 2) return null;
  return <div className="ds-scroll-dots" role="group" aria-label={label + ' controls'}>
    {Array.from({ length: count }, (_, index) => (
      <button type="button" key={index} className="ds-scroll-dot"
        aria-label={label + ' ' + (index + 1) + ' of ' + count}
        aria-current={index === active ? 'true' : undefined}
        onClick={() => select(index)} />
    ))}
    {togglePause && <button type="button" className="ds-scroll-pause" onClick={togglePause}>
      {paused ? 'Play' : 'Pause'} automatic scrolling
    </button>}
  </div>;
}

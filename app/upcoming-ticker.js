'use client';

import { useEffect, useRef, useState } from 'react';
import { siteUrl } from '../lib/urls';

export function UpcomingTicker({ entries }) {
  const viewport = useRef(null);
  const group = useRef(null);
  const [metrics, setMetrics] = useState({ width: 0, copies: 1 });
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const update = () => {
      const width = group.current.getBoundingClientRect().width;
      if (width) setMetrics({ width, copies: 1 + Math.ceil(viewport.current.clientWidth / width) });
    };
    const observer = new ResizeObserver(update);
    observer.observe(viewport.current);
    observer.observe(group.current);
    update();
    return () => observer.disconnect();
  }, []);

  return <div className="ds-marquee">
    <div className="ds-marquee-viewport" ref={viewport}>
      <div className="ds-marquee-track" data-paused={paused} style={{
        '--ticker-step': -metrics.width + 'px', '--ticker-duration': Math.max(4, metrics.width / 42) + 's'
      }}>
        {Array.from({ length: metrics.copies }, (_, index) => (
          <div key={index} ref={index === 0 ? group : undefined} className="ds-marquee-group" aria-hidden={index > 0 || undefined}>
            {entries.map(event => {
              const link = event.links?.[0];
              return <div key={event.slug} className="ds-marquee-item">
                <span>{event.title}</span>
                {!event.sample && <a tabIndex={index > 0 ? -1 : undefined} href={link?.url || siteUrl('/events/' + event.slug)}>{link?.label || 'View event'}</a>}
                <span className="ds-marquee-dot" aria-hidden="true" />
              </div>;
            })}
          </div>
        ))}
      </div>
    </div>
    <button type="button" onClick={() => setPaused(value => !value)} aria-label={paused ? 'Play upcoming events ticker' : 'Pause upcoming events ticker'}>
      {paused ? 'Play' : 'Pause'}
    </button>
  </div>;
}

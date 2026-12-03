'use client';

import { useEffect, useState } from 'react';
import { ScrollDots } from './scroll-dots';
import { siteUrl } from '../lib/urls';

export function AchievementCarousel({ entries }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const entry = entries[index % entries.length];

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (entries.length < 2 || paused || interacting || reduceMotion) return;
    const timer = window.setInterval(() => setIndex(current => (current + 1) % entries.length), 5000);
    return () => window.clearInterval(timer);
  }, [entries.length, paused, interacting, reduceMotion]);

  return <div className="ds-carousel" role="group" aria-label="Chapter achievements carousel"
    onMouseEnter={() => setInteracting(true)} onMouseLeave={() => setInteracting(false)}
    onFocusCapture={event => { if (!event.target.classList.contains('ds-scroll-pause')) setPaused(true); }}>
    <article className="ds-carousel-slide">
      {entry.poster && <img src={siteUrl(entry.poster)} alt={entry.posterAlt} loading="lazy" />}
      <div><h3>{entry.sample ? entry.title : <a href={siteUrl('/achievements/' + entry.slug)}>{entry.title}</a>}</h3><p>{entry.description}</p>
        {!entry.sample && <a className="ds-button ds-outline" href={siteUrl('/achievements/' + entry.slug)}>View achievement</a>}
      </div>
    </article>
    <ScrollDots label="Achievement" count={entries.length} active={index % entries.length}
      select={setIndex} paused={paused} togglePause={reduceMotion ? undefined : () => setPaused(value => !value)} />
  </div>;
}

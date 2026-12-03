'use client';

import { useEffect, useRef, useState } from 'react';
import { ScrollDots } from './scroll-dots';

export function HorizontalScroll({ label, variant, children }) {
  const viewport = useRef(null);
  const [pages, setPages] = useState(1);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const element = viewport.current;
    const update = () => {
      const max = element.scrollWidth - element.clientWidth;
      const pages = element.clientWidth > 0 && max > 2 ? 1 + Math.ceil(max / element.clientWidth) : 1;
      setPages(pages);
      setActive(element.scrollLeft >= max - 3 ? pages - 1 : Math.min(pages - 1, Math.round(element.scrollLeft / element.clientWidth) || 0));
    };
    element.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    observer.observe(element.firstElementChild);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReduced(motion.matches);
    motion.addEventListener('change', updateMotion);
    update();
    updateMotion();
    return () => { observer.disconnect(); element.removeEventListener('scroll', update); motion.removeEventListener('change', updateMotion); };
  }, []);

  function go(direction) {
    const list = viewport.current;
    const maximum = list.scrollWidth - list.clientWidth;
    const track = list.firstElementChild;
    const card = track.firstElementChild;
    const gap = Number.parseFloat(getComputedStyle(track).columnGap) || 0;
    const step = (card?.getBoundingClientRect().width ?? list.clientWidth) + gap;
    const destination = direction > 0 && list.scrollLeft >= maximum - 3 ? 0
      : direction < 0 && list.scrollLeft <= 3 ? maximum : list.scrollLeft + direction * step;
    list.scrollTo({ left: destination, behavior: reduced ? 'instant' : 'smooth' });
  }

  useEffect(() => {
    if (pages < 2 || paused || hovered || reduced) return;
    const timer = window.setInterval(() => go(1), 5000);
    return () => window.clearInterval(timer);
  }, [pages, paused, hovered, reduced, variant]);

  return <div className={'ds-scroll ds-scroll-' + variant} aria-label={label} role="group"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocusCapture={event => { if (!event.target.classList.contains('ds-scroll-pause')) setPaused(true); }}>
    <div className="ds-scroll-viewport" ref={viewport} tabIndex={pages > 1 ? 0 : undefined}>
      <div className="ds-scroll-track">{children}</div>
    </div>
    <ScrollDots label="Event page" count={pages} active={active} paused={paused}
      select={index => viewport.current.scrollTo({left:index * viewport.current.clientWidth, behavior:reduced ? 'instant' : 'smooth'})}
      togglePause={reduced ? undefined : () => setPaused(value => !value)} />
  </div>;
}

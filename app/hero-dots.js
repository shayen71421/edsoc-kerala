'use client';

import { useEffect, useRef } from 'react';

const spacing = 16;
const reach = 145;

export default function HeroDots() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const grid = canvas.parentElement;
    const hero = grid.parentElement;
    const context = canvas.getContext('2d');
    if (!context) return;

    const interactive = window.matchMedia('(min-width: 1000px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let width = 0;
    let height = 0;
    let points = [];
    let pointer = null;
    let frame = 0;

    function draw() {
      frame = 0;
      context.clearRect(0, 0, width, height);
      let moving = false;
      for (const point of points) {
        const dx = pointer ? point.x - pointer.x : 0;
        const dy = pointer ? point.y - pointer.y : 0;
        const distance = Math.hypot(dx, dy);
        const strength = pointer ? Math.max(0, 1 - distance / reach) : 0;
        const push = strength * 12 / Math.max(distance, 1);
        const targetX = dx * push;
        const targetY = dy * push;
        point.offsetX += (targetX - point.offsetX) * .26;
        point.offsetY += (targetY - point.offsetY) * .26;
        point.glow += (strength - point.glow) * .24;
        if (Math.abs(targetX - point.offsetX) + Math.abs(targetY - point.offsetY) > .12 ||
            Math.abs(strength - point.glow) > .012) moving = true;

        const glow = point.glow;
        context.fillStyle = `rgba(${Math.round(174 + 81 * glow)},${Math.round(166 - 31 * glow)},${Math.round(155 - 116 * glow)},${.31 + .64 * glow})`;
        context.beginPath();
        context.arc(point.x + point.offsetX, point.y + point.offsetY, 1.15 + .55 * glow, 0, 2 * Math.PI);
        context.fill();
      }
      if (moving) schedule();
    }

    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(draw);
    }

    function resize() {
      cancelAnimationFrame(frame);
      frame = 0;
      pointer = null;
      const bounds = grid.getBoundingClientRect();
      width = bounds.width;
      height = bounds.height;
      grid.dataset.active = String(interactive.matches && width > 0 && height > 0);
      if (grid.dataset.active !== 'true') return;

      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.ceil(width * ratio);
      canvas.height = Math.ceil(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      points = [];
      for (let y = spacing / 2; y < height; y += spacing) {
        for (let x = spacing / 2; x < width; x += spacing) {
          points.push({ x, y, offsetX: 0, offsetY: 0, glow: 0 });
        }
      }
      draw();
    }

    function leave() {
      if (!pointer) return;
      pointer = null;
      schedule();
    }

    function move(event) {
      if (grid.dataset.active !== 'true' || event.pointerType === 'touch') return;
      const bounds = grid.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      if (x < 0 || x > width || y < 0 || y > height) return leave();
      pointer = { x, y };
      schedule();
    }

    const observer = new ResizeObserver(resize);
    observer.observe(grid);
    interactive.addEventListener('change', resize);
    hero.addEventListener('pointermove', move, { passive: true });
    hero.addEventListener('pointerleave', leave);
    resize();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      interactive.removeEventListener('change', resize);
      hero.removeEventListener('pointermove', move);
      hero.removeEventListener('pointerleave', leave);
    };
  }, []);

  return <div className="ds-hero-dots" aria-hidden="true"><canvas ref={canvasRef} /></div>;
}

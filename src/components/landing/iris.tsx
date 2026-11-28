"use client";

import { useEffect, useRef, useState } from "react";

const blades = Array.from({ length: 9 }, (_, index) => index);
const marks = Array.from({ length: 48 }, (_, index) => index);

export function Iris() {
  const scope = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const node = scope.current;
    if (!node || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let visible = false;
    let frame = 0;
    let irisTop = 0;
    let irisHeight = 0;
    const measure = () => {
      const bounds = node.getBoundingClientRect();
      irisTop = bounds.top + window.scrollY;
      irisHeight = bounds.height;
    };
    const paint = () => {
      frame = 0;
      const progress = Math.min(1, Math.max(0, (window.innerHeight * 0.94 + window.scrollY - irisTop) / (irisHeight + window.innerHeight * 0.3)));
      node.style.setProperty("--iris-travel", `${12 + progress * 47}px`);
      node.style.setProperty("--iris-twist", `${(1 - progress) * -19}deg`);
    };
    const request = () => { if (visible && !frame) frame = requestAnimationFrame(paint); };
    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible) measure();
      request();
    });
    const resize = new ResizeObserver(() => { measure(); request(); });
    observer.observe(node);
    resize.observe(node);
    window.addEventListener("scroll", request, { passive: true });
    return () => {
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("scroll", request);
      cancelAnimationFrame(frame);
    };
  }, []);

  return <button ref={scope} type="button" className="iris-control" aria-pressed={open} onClick={() => setOpen(!open)} aria-label="Open the aperture">
    <svg className="iris-graphic" viewBox="0 0 420 420" aria-hidden="true">
      <defs>
        <radialGradient id="iris-case">
          <stop offset="78%" stopColor="#111318" />
          <stop offset="96%" stopColor="#262c36" />
          <stop offset="100%" stopColor="#12161e" />
        </radialGradient>
        <radialGradient id="iris-light">
          <stop stopColor="#aed0ff" />
          <stop offset="0.38" stopColor="#457cff" />
          <stop offset="1" stopColor="#0b143b" />
        </radialGradient>
        <linearGradient id="iris-matte" x2="1" y2="1">
          <stop stopColor="#282d36" />
          <stop offset="1" stopColor="#12141a" />
        </linearGradient>
        <linearGradient id="iris-satin" x2="1" y2="1">
          <stop stopColor="#313744" />
          <stop offset="1" stopColor="#13151c" />
        </linearGradient>
        <clipPath id="iris-mask"><circle cx="210" cy="210" r="136" /></clipPath>
      </defs>
      <circle cx="210" cy="210" r="199" fill="url(#iris-case)" stroke="#343c4d" />
      {marks.map((index) => <line key={index} x1="210" x2="210" y1="19" y2={index % 6 === 0 ? 35 : 28} transform={`rotate(${index * 7.5} 210 210)`} stroke={index % 6 === 0 ? "#7aa4ff" : "#646e82"} />)}
      <circle cx="210" cy="210" r="161" fill="#0c0e12" stroke="#333945" />
      <circle cx="210" cy="210" r="140" fill="url(#iris-light)" />
      <g clipPath="url(#iris-mask)">
        {blades.map((index) => <g key={index} transform={`rotate(${index * 40} 210 210)`}>
          <path className="iris-blade" d="M208 207L402 160 436 336 175 430Z" fill={index % 2 ? "url(#iris-matte)" : "url(#iris-satin)"} stroke="#626a7c" strokeWidth=".75" />
        </g>)}
      </g>
      <circle cx="210" cy="210" r="138" fill="none" stroke="#444d60" strokeWidth="2" />
    </svg>
    <span className="aperture-caption"><span className="aperture-dot" />{open ? "Aperture open" : "Open aperture"}</span>
  </button>;
}

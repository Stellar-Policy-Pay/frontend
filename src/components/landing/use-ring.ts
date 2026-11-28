"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createRingPainter, drawDisc, geometryFor } from "./ring-canvas";
import { stages } from "./stages";

const limit = (value: number) => Math.round(Math.min(stages.length - 1, Math.max(0, value)) * 1000) / 1000;
const ease = (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

export function useRing() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const disc = useRef<HTMLCanvasElement>(null);
  const ticks = useRef<HTMLCanvasElement>(null);
  const brand = useRef<HTMLImageElement>(null);
  const objects = useRef<(HTMLButtonElement | null)[]>([]);
  const target = useRef(0);
  const slider = useRef<(index: number, snap?: boolean) => void>(() => {});
  const drag = useRef<{ x: number; lastX: number; time: number; start: number; velocity: number; moved: boolean } | null>(null);
  const blockClick = useRef(false);
  const [active, setActive] = useState(0);
  const [ready, setReady] = useState(false);
  const [interacted, setInteracted] = useState(false);

  useEffect(() => {
    const root = section.current;
    const stageNode = stage.current;
    const discNode = disc.current;
    const tickNode = ticks.current;
    if (!root || !stageNode || !discNode || !tickNode) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let geometry = geometryFor(stageNode.clientWidth, stageNode.clientHeight);
    let painter = createRingPainter(tickNode, geometry);
    let startY = 0;
    let segment = geometry.height * 0.8;
    let current = 0;
    let rendered = -1;
    let index = 0;
    let previousTime = 0;
    let frame = 0;
    let snapTimer = 0;
    let lock = 0;
    let delta = 0;
    let tween: { from: number; to: number; start: number } | undefined;

    function render(pos: number, velocity = 0, force = false) {
      const rotation = -pos * geometry.step;
      if (force || rendered !== pos) painter(rotation);
      brand.current?.style.setProperty("--blade-angle", `${rotation * 3}rad`);
      objects.current.forEach((node, i) => {
        if (!node) return;
        const d = i - pos;
        const angle = d * geometry.step;
        const visible = Math.abs(d) < 1.9;
        node.style.visibility = visible ? "visible" : "hidden";
        if (!visible) return;
        const x = geometry.cx + Math.sin(angle) * geometry.rail;
        const y = geometry.cy - Math.cos(angle) * geometry.rail;
        node.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%) rotate(${angle}rad) scale(${1 - Math.min(0.38, Math.abs(d) * 0.22)})`;
        node.style.opacity = String(1 - Math.min(0.73, Math.abs(d) * 0.56));
        node.style.setProperty("--motion-blur", `${Math.round(Math.min(6, Math.abs(velocity) * 2.6) * 2) / 2}px`);
        node.style.setProperty("--accessory-progress", String(Math.max(0, 1 - Math.abs(d) * 1.15)));
      });
      const next = Math.round(pos);
      if (next !== index) {
        index = next;
        setActive(next);
      }
      rendered = pos;
    }

    function animate(time: number) {
      frame = 0;
      const dt = Math.min(0.05, (time - (previousTime || time - 16)) / 1000);
      previousTime = time;
      if (tween) {
        const t = Math.min(1, (time - tween.start) / 760);
        window.scrollTo({ top: startY + (tween.from + (tween.to - tween.from) * ease(t)) * segment, behavior: "instant" });
        if (t === 1) tween = undefined;
      }
      const previous = current;
      current = media.matches ? target.current : current + (target.current - current) * (1 - Math.exp(-dt * 13));
      if (Math.abs(target.current - current) < 0.001) current = target.current;
      if (rendered !== current) render(current, current === target.current ? 0 : (current - previous) / dt);
      if (tween || current !== target.current) frame = requestAnimationFrame(animate);
    }

    function requestPaint() {
      if (!frame) frame = requestAnimationFrame(animate);
    }

    function resize() {
      if (!stageNode || !root || !discNode || !tickNode) return;
      geometry = geometryFor(stageNode.clientWidth, stageNode.clientHeight);
      startY = root.getBoundingClientRect().top + window.scrollY;
      segment = geometry.height * 0.8;
      stageNode.style.setProperty("--index-x", `${geometry.cx}px`);
      stageNode.style.setProperty("--index-y", `${geometry.cy - geometry.radius}px`);
      drawDisc(discNode, geometry);
      painter = createRingPainter(tickNode, geometry);
      render(current, 0, true);
    }

    function setPosition(pos: number, snap = true) {
      const next = limit(pos);
      clearTimeout(snapTimer);
      setInteracted(true);
      if (media.matches) {
        target.current = next;
        requestPaint();
        return;
      }
      const y = (window.scrollY - startY) / segment;
      if (snap) {
        tween = { from: limit(y), to: next, start: performance.now() };
        lock = performance.now() + 780;
      } else {
        tween = undefined;
        target.current = next;
        window.scrollTo({ top: startY + next * segment, behavior: "instant" });
      }
      requestPaint();
    }

    slider.current = setPosition;

    function onScroll() {
      if (media.matches) return;
      const offset = window.scrollY - startY;
      const position = limit(offset / segment);
      if (position !== target.current) {
        target.current = position;
        requestPaint();
      }
      clearTimeout(snapTimer);
      if (drag.current || tween || offset <= 0 || offset >= (stages.length - 1) * segment) return;
      snapTimer = window.setTimeout(() => {
        if (Math.abs(target.current - Math.round(target.current)) > 0.015) setPosition(Math.round(target.current));
      }, 170);
    }

    function onWheel(event: WheelEvent) {
      if (media.matches || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const direction = Math.sign(event.deltaY);
      const selected = Math.round(target.current);
      const scroll = window.scrollY - startY;
      if (scroll < -2 || scroll > segment * (stages.length - 1) + 2) return;
      if ((!selected && direction < 0) || (selected === stages.length - 1 && direction > 0)) return;
      event.preventDefault();
      if (performance.now() < lock || drag.current) return;
      delta += event.deltaY * (event.deltaMode ? 20 : 1);
      if (Math.abs(delta) < 24) return;
      setPosition(selected + Math.sign(delta));
      delta = 0;
    }

    resize();
    onScroll();
    void document.fonts.ready.then(() => { if (stageNode.isConnected) render(current, 0, true); });
    const observer = new ResizeObserver(resize);
    observer.observe(stageNode);
    window.addEventListener("scroll", onScroll, { passive: true });
    stageNode.addEventListener("wheel", onWheel, { passive: false });
    setReady(true);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      stageNode.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame);
      clearTimeout(snapTimer);
    };
  }, []);

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    blockClick.current = false;
    drag.current = { x: event.clientX, lastX: event.clientX, time: event.timeStamp, start: target.current, velocity: 0, moved: false };
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const value = drag.current;
    if (!value || ((event.buttons & 1) === 0 && event.pointerType !== "touch")) return;
    const dx = event.clientX - value.x;
    if (!value.moved && Math.abs(dx) < 7) return;
    if (!value.moved) event.currentTarget.setPointerCapture(event.pointerId);
    value.moved = true;
    const width = stage.current?.clientWidth ?? 1000;
    const railStep = width * (width < 860 ? 0.83 : 0.41);
    value.velocity = (event.clientX - value.lastX) / Math.max(8, event.timeStamp - value.time) * 1000 / railStep;
    value.lastX = event.clientX;
    value.time = event.timeStamp;
    slider.current(value.start - dx / railStep, false);
  }

  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const value = drag.current;
    drag.current = null;
    if (!value?.moved) return;
    blockClick.current = true;
    const fling = event.timeStamp - value.time < 100 ? Math.max(-1.2, Math.min(1.2, value.velocity * 0.22)) : 0;
    slider.current(Math.round(target.current - fling));
  }

  return {
    section, stage, disc, ticks, brand, objects, active, ready, interacted, blockClick,
    select: (index: number) => slider.current(index),
    pointer: { onPointerDown: pointerDown, onPointerMove: pointerMove, onPointerUp: pointerUp, onPointerCancel: pointerUp },
  };
}

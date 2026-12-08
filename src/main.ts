import "./style.css";
import { mountCluster } from "./cluster";

const root = document.documentElement;

// Theme: paper by default, remembers the toggle.
const saved = localStorage.getItem("theme");
if (saved === "dark" || saved === "light") root.dataset.theme = saved;
document.querySelector<HTMLButtonElement>("#theme")?.addEventListener("click", () => {
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  localStorage.setItem("theme", next);
});

// The cluster in the hero.
const svg = document.querySelector<SVGSVGElement>("#cluster");
const log = document.querySelector<HTMLElement>("#cluster-log");
const status = document.querySelector<HTMLElement>("#cluster-status");
if (svg && log && status) mountCluster(svg, log, status);

// Local time in Vellore.
const clock = document.querySelector<HTMLElement>("#clock");
if (clock) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });
  const tick = () => (clock.textContent = fmt.format(new Date()));
  tick();
  setInterval(tick, 20_000);
}

// Quiet reveal on scroll.
const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (e.isIntersecting) {
        e.target.classList.add("in");
        io.unobserve(e.target);
      }
    }
  },
  { rootMargin: "0px -6% -8% 0px" },
);
document.querySelectorAll(".reveal").forEach((n) => io.observe(n));

// Horizontal mode: on a big enough screen the page is pinned and every
// section is one full-screen panel. A scroll gesture moves exactly one panel,
// sliding the next one in from the right. Small screens, and anyone who asked
// for reduced motion, get the normal vertical page.
const mq = window.matchMedia(
  "(min-width: 1100px) and (min-height: 680px) and (prefers-reduced-motion: no-preference)",
);
const main = document.querySelector<HTMLElement>("main");
const track = document.querySelector<HTMLElement>(".track");
const bar = document.querySelector<HTMLElement>("#progress");

if (main && track) {
  const panels = Array.from(track.children) as HTMLElement[];
  let stops: number[] = [0];
  let max = 0;
  let anim = 0; // rAF id while a slide is running
  let animEnd = 0;
  let lastWheel = 0;
  let idle = 0;
  const on = () => root.classList.contains("hz");

  const update = () => {
    if (!on()) return;
    const x = Math.min(Math.max(window.scrollY, 0), max);
    track.style.transform = `translate3d(${-x}px,0,0)`;
    if (bar) bar.style.transform = `scaleX(${max ? x / max : 0})`;
  };

  const nearest = () => {
    let best = 0;
    for (let i = 1; i < stops.length; i++)
      if (Math.abs(stops[i] - window.scrollY) < Math.abs(stops[best] - window.scrollY)) best = i;
    return best;
  };

  const slideTo = (index: number) => {
    const i = Math.min(Math.max(index, 0), stops.length - 1);
    const from = window.scrollY;
    const to = stops[i];
    cancelAnimationFrame(anim);
    if (Math.abs(to - from) < 1) return;
    const start = performance.now();
    const ms = 750;
    const frame = (now: number) => {
      const t = Math.min((now - start) / ms, 1);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      window.scrollTo(0, from + (to - from) * eased);
      if (t < 1) anim = requestAnimationFrame(frame);
      else {
        anim = 0;
        animEnd = now;
      }
    };
    anim = requestAnimationFrame(frame);
  };

  const layout = () => {
    root.classList.toggle("hz", mq.matches);
    if (!mq.matches) {
      cancelAnimationFrame(anim);
      anim = 0;
      main.style.height = "";
      track.style.transform = "";
      return;
    }
    stops = panels.map((p) => p.offsetLeft);
    max = stops[stops.length - 1];
    main.style.height = `${max + window.innerHeight}px`;
    update();
  };

  const indexOf = (hash: string) => {
    if (hash.length < 2) return -1;
    const target = document.getElementById(hash.slice(1));
    if (!target) return -1;
    return target === main ? 0 : panels.indexOf(target as HTMLElement);
  };

  layout();
  if (on()) {
    const i = indexOf(location.hash);
    window.scrollTo(0, stops[i > 0 ? i : nearest()]);
  }
  mq.addEventListener("change", layout);
  window.addEventListener("resize", () => {
    const i = nearest();
    layout();
    if (on()) window.scrollTo(0, stops[i]);
  });
  new ResizeObserver(layout).observe(track);
  document.fonts?.ready.then(layout);

  // Any scroll that wasn't ours (scrollbar drag, touch) settles on a panel.
  window.addEventListener(
    "scroll",
    () => {
      update();
      if (!on() || anim) return;
      clearTimeout(idle);
      idle = window.setTimeout(() => !anim && on() && slideTo(nearest()), 160);
    },
    { passive: true },
  );

  // One wheel or trackpad gesture = one panel. The gap check swallows the
  // inertia tail a trackpad keeps sending after the slide has finished.
  window.addEventListener(
    "wheel",
    (e) => {
      if (!on() || e.ctrlKey) return;
      e.preventDefault();
      const now = performance.now();
      const gap = now - lastWheel;
      lastWheel = now;
      if (anim || (gap < 120 && now - animEnd < 900)) return;
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 4) return;
      slideTo(nearest() + (d > 0 ? 1 : -1));
    },
    { passive: false },
  );

  window.addEventListener("keydown", (e) => {
    if (!on() || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = e.target as HTMLElement;
    const onControl = el.closest("a, button, [role=button]") !== null;
    let to: number;
    if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown") to = nearest() + 1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") to = nearest() - 1;
    else if (e.key === " " && !onControl) to = nearest() + (e.shiftKey ? -1 : 1);
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = stops.length - 1;
    else return;
    e.preventDefault();
    if (!anim) slideTo(to);
  });

  // Section links jump to their panel.
  document.addEventListener("click", (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a || !on()) return;
    const i = indexOf(a.getAttribute("href") ?? "");
    if (i < 0) return;
    e.preventDefault();
    slideTo(i);
  });
}

"use client";

/* eslint-disable @next/next/no-img-element -- Local source media retains its captured format. */

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, Play, Pause } from "lucide-react";
import { asset, destination, type Media, type LinkItem, type Fact } from "./content";

export function Action({ href, children, className = "" }: {
  href: string; children: React.ReactNode; className?: string;
}) {
  return <a className={`action ${className}`} href={destination(href)}>
    {children}<ArrowRight size={17} aria-hidden />
  </a>;
}

export function Photo({ url, alt = "", eager = false }: {
  url: string; alt?: string; eager?: boolean;
}) {
  const src = asset(url);
  return src ? <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" /> : null;
}

export function Film({ image, video, eager = false }: Media & { eager?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [manual, setManual] = useState(false);
  const src = asset(video);
  useEffect(() => {
    const element = ref.current;
    if (!element || manual || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void element.play().catch(() => {});
      else element.pause();
    }, { threshold: 0.15 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [manual]);
  if (!src) return <Photo url={image} eager={eager} />;
  return <div className="film">
    <video ref={ref} src={src} poster={asset(image) || undefined} loop muted playsInline
      preload={eager ? "auto" : "none"} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
    <button type="button" className="film-control" aria-label={playing ? "Pause video" : "Play video"}
      onClick={() => {
        setManual(true);
        const element = ref.current;
        if (!element) return;
        if (element.paused) void element.play().catch(() => {});
        else element.pause();
      }}>
      {playing ? <Pause size={18} /> : <Play size={18} />}
    </button>
  </div>;
}

export function Hero({ title, detail, image, video, home = false, article = false }: Media & {
  title: string; detail?: string; home?: boolean; article?: boolean;
}) {
  const hasMedia = Boolean(asset(image) || asset(video));
  return <section className={`hero ${home ? "hero-home" : ""} ${article ? "hero-article" : ""} ${hasMedia ? "" : "hero-plain"}`}>
    <div className="site-container hero-copy">
      {home && <p className="eyebrow">North America · Solar &amp; Storage</p>}
      <h1>{title}</h1>
      {detail && <p className="hero-detail">{detail}</p>}
      {home && <a className="hero-jump" href="#about"><ArrowDown size={18} /> Explore the site</a>}
    </div>
    {hasMedia && <div className="hero-media"><Film image={image} video={video} eager /></div>}
  </section>;
}

export function Reveal({ children, className = "", id }: {
  children: React.ReactNode; className?: string; id?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!ref.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("revealed");
      observer.unobserve(entry.target);
    }, { threshold: 0.08 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return <section className={`reveal ${className}`} ref={ref} id={id}>{children}</section>;
}

type SolarContent = {
  title: string; text: string; image: string; mobileImage?: string;
  items: { letter: string; title: string; text: string }[];
};

export function SolarPhilosophy({ content, href }: { content: SolarContent; href?: string }) {
  const [solar, setSolar] = useState<number | null>(null);
  return <Reveal className="home-solar">
    <picture className="home-solar-image">
      {content.mobileImage && <source media="(max-width: 739px)"
        srcSet={asset(content.mobileImage)} />}
      <Photo url={content.image} />
    </picture>
    <div className="home-wrap home-solar-copy">
      <h2 className="home-heading">{content.title}</h2>
      <p>{content.text}</p>
      {href && <Action href={href}>Learn More</Action>}
    </div>
    <div className="home-solar-grid" aria-label="SOLAR philosophy">
      {content.items.map((item, i) => <div key={item.letter} className={solar === i ? "home-solar-item is-active" : "home-solar-item"}>
        <button type="button" aria-expanded={solar === i}
          onClick={() => setSolar(solar === i ? null : i)}>
          <span>{item.letter}</span>{item.title}
        </button>
        <p className={solar === i ? "is-expanded" : ""}>{item.text}</p>
      </div>)}
    </div>
  </Reveal>;
}

export function Metric({ value, label }: { value: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(value);
  useEffect(() => {
    const target = value.match(/^(\d+(?:\.\d+)?)(.*)$/);
    if (!target || !ref.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let handle = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      function frame(now: number) {
        const progress = Math.min(1, (now - start) / 1050);
        const digits = target![1].split(".")[1]?.length ?? 0;
        setCount((Number(target![1]) * (1 - (1 - progress) ** 3)).toFixed(digits) + target![2]);
        if (progress < 1) handle = requestAnimationFrame(frame);
      }
      handle = requestAnimationFrame(frame);
    }, { threshold: 0.5 });
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(handle);
    };
  }, [value]);
  return <div className="metric" ref={ref}><strong aria-hidden>{count}</strong>
    <span className="sr-only">{value}</span><span>{label}</span></div>;
}

type Slide = Media & { title: string; text: string; links?: LinkItem[]; facts?: Fact[] };
export function Carousel({ items, label, autoplay = false, className = "", mouseDrag = false }: {
  items: Slide[]; label: string; autoplay?: boolean; className?: string; mouseDrag?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  const stopAuto = paused || hovered || focused;
  const touch = useRef<number | null>(null);
  const mouseStart = useRef<number | null>(null);
  const move = (dir: number) => setIndex((i) => (i + dir + items.length) % items.length);
  useEffect(() => {
    if (!autoplay || stopAuto || items.length < 2) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % items.length), 6200);
    return () => clearInterval(timer);
  }, [autoplay, stopAuto, items.length]);
  const current = items[index];
  if (!current) return null;
  const mediaExists = Boolean(asset(current.image) || asset(current.video));
  return <div className={`carousel ${className}`.trim()} role="region" aria-label={label} aria-roledescription="carousel"
    onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }}
    onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    onKeyDown={(event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    }}
    onTouchStart={(event) => { touch.current = event.touches[0]?.clientX ?? null; }}
    onTouchEnd={(event) => {
      if (touch.current === null) return;
      const dx = event.changedTouches[0].clientX - touch.current;
      if (Math.abs(dx) > 45) move(dx < 0 ? 1 : -1);
      touch.current = null;
    }}>
    <div key={index} className={`slide ${mediaExists ? "" : "slide-copy-only"}`}>
      {mediaExists && <div className="slide-media"
        onDragStart={mouseDrag ? (event) => event.preventDefault() : undefined}
        onPointerDown={mouseDrag ? (event) => {
          if (event.pointerType !== "mouse" || event.button !== 0) return;
          mouseStart.current = event.clientX;
          event.currentTarget.setPointerCapture(event.pointerId);
        } : undefined}
        onPointerUp={mouseDrag ? (event) => {
          if (mouseStart.current === null) return;
          const dx = event.clientX - mouseStart.current;
          mouseStart.current = null;
          if (Math.abs(dx) > 45) move(dx < 0 ? 1 : -1);
        } : undefined}
        onLostPointerCapture={mouseDrag ? () => { mouseStart.current = null; } : undefined}>
        <Film image={current.image} video={current.video} />
      </div>}
      <div className="slide-copy" aria-live={autoplay && !stopAuto ? "off" : "polite"}>
        <h3>{current.title || label}</h3>
        {current.text && <p>{current.text}</p>}
        {Boolean(current.facts?.length) && (
          <dl className="slide-facts">
            {current.facts?.map(({ label, value }) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        )}
        {current.links?.map((link) =>
          <Action key={link.href} href={link.href}>{link.title.replace(/\s*>$/, "")}</Action>)}
      </div>
    </div>
    {items.length > 1 && <div className="carousel-controls">
      {autoplay && <button className="icon-button" type="button" onClick={() => setPaused(!paused)}
        aria-label={paused ? "Resume slideshow" : "Pause slideshow"}>
        {paused ? <Play size={17} /> : <Pause size={17} />}
      </button>}
      <button className="icon-button" type="button" onClick={() => move(-1)} aria-label="Previous slide"><ArrowLeft size={20} /></button>
      <div className="carousel-dots">
        {items.map((item, i) => <button key={i} type="button" className={i === index ? "current" : ""}
          aria-current={i === index} aria-label={`Show slide ${i + 1}`} title={item.title}
          onClick={() => setIndex(i)} />)}
      </div>
      <button className="icon-button" type="button" onClick={() => move(1)} aria-label="Next slide"><ArrowRight size={20} /></button>
    </div>}
  </div>;
}

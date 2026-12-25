"use client";

import { useId, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { destination, type Block, type Page } from "./content";
import { Action, Carousel, Film, Metric, Photo, Reveal } from "./Primitives";
import "./demo.css";

function ProductAdvantages({ block }: { block: Block }) {
  const [active, setActive] = useState(0);
  const id = useId();
  return <Reveal className="product-band product-advantages" id="core-advantages">
    <div className="site-container">
      <header className="product-advantages-heading">
        <h2>{block.title}</h2>
        {block.text[0] && <p className="product-advantages-subtitle">{block.text[0]}</p>}
      </header>
      <div className="product-advantage-carousel" role="region" aria-label={block.title}
        aria-roledescription="carousel"
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          setActive((index) => (index + (event.key === "ArrowRight" ? 1 : -1) + block.items.length) % block.items.length);
        }}
        onTouchStart={(event) => { event.currentTarget.dataset.touchX = String(event.touches[0]?.clientX ?? ""); }}
        onTouchEnd={(event) => {
          const touchStart = event.currentTarget.dataset.touchX;
          if (touchStart === undefined || touchStart === "") return;
          const start = Number(touchStart);
          const end = event.changedTouches[0]?.clientX ?? start;
          if (Number.isFinite(start) && Math.abs(end - start) > 45) {
            setActive((index) => (index + (end < start ? 1 : -1) + block.items.length) % block.items.length);
          }
          delete event.currentTarget.dataset.touchX;
        }}>
        <div className="product-advantage-viewport">
          <div className="product-advantage-grid" id={`${id}-slides`} style={{ "--advantage-index": active } as React.CSSProperties}>
        {block.items.map((item, index) => (
          <article className="product-advantage" key={item.title} data-active={active === index} role="group"
            aria-roledescription="slide" aria-label={`${String(index + 1).padStart(2, "0")} of ${block.items.length}`}>
            <span className="product-advantage-number">{String(index + 1).padStart(2, "0")}</span>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </article>
        ))}
          </div>
        </div>
        {block.items.length > 1 && <div className="product-advantage-controls">
          <button type="button" className="product-advantage-arrow" aria-label="Previous advantage"
            onClick={() => setActive((index) => (index - 1 + block.items.length) % block.items.length)}>
            <ArrowLeft size={18} aria-hidden />
          </button>
          <div className="product-advantage-dots" aria-label="Choose advantage">
            {block.items.map((item, index) => <button type="button" key={item.title}
              aria-label={`Show advantage ${index + 1}: ${item.title}`} aria-current={active === index}
              onClick={() => setActive(index)} />)}
          </div>
          <button type="button" className="product-advantage-arrow" aria-label="Next advantage"
            onClick={() => setActive((index) => (index + 1) % block.items.length)}>
            <ArrowRight size={18} aria-hidden />
          </button>
        </div>}
      </div>
    </div>
    <div className="product-advantages-backdrop" aria-hidden="true"><Photo url={block.image} eager /></div>
  </Reveal>;
}

function ProductSection({ block }: { block: Block }) {
  const { mode, title, items, links, text, image } = block;
  if (mode === "product-feature") {
    return <Reveal className="product-feature">
      <div className="product-feature-media"><Photo url={image} /></div>
      <div className="product-feature-copy">
        <h3>{title}</h3>
        {text.map((paragraph) => <p key={paragraph}>{paragraph.replace(/\.\.$/, ".")}</p>)}
        {links.map((link) => <Action className="product-cta" key={link.href} href={link.href}>
          {link.title}
        </Action>)}
      </div>
    </Reveal>;
  }
  if (mode === "product-models" || mode === "product-series") {
    const series = mode === "product-series";
    return <Reveal className={series ? "product-band product-series" : "product-models"}
      id={series ? "product-series" : undefined}>
      <div className="site-container">
        {series ? <h2>{title}</h2> : <h3>{title}</h3>}
        <ul className={series ? "product-series-grid" : "product-model-grid"}>
          {items.map((item) => (
            <li key={item.title}>
              <a className={series ? "product-series-card" : "product-model-card"}
                href={destination(item.links[0]?.href ?? "")}>
                <div className="product-card-media"><Photo url={item.image} /></div>
                <div className="product-card-copy">
                  <strong>{item.title}</strong>
                  <span>{series ? "Explore series" : "View product"} <ArrowUpRight size={15} /></span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </Reveal>;
  }
  if (mode === "product-stats") {
    return <Reveal className="product-band product-stats">
      <div className="site-container">
        <div><h2>{title}</h2>{text.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
        <div className="product-stats-grid">{block.metrics?.map((metric) =>
          <Metric key={metric.label} {...metric} />)}</div>
      </div>
    </Reveal>;
  }
  if (mode === "product-advantages") return <ProductAdvantages block={block} />;
  if (mode === "product-certifications" || mode === "product-stories") {
    const certificates = mode === "product-certifications";
    return <Reveal className={certificates ? "product-band product-awards" : "product-band product-stories"}
      id={certificates ? "certifications" : "product-stories"}>
      <div className="site-container">
        <h2>{title}</h2>
        <Carousel label={title} items={items} mouseDrag className={certificates ? "award-carousel" : "story-carousel"} />
        {links.map(({ href, title }) => <Action key={href} href={href} className="product-cta">
          {title.replace(/\s*>$/, "")}
        </Action>)}
      </div>
    </Reveal>;
  }
  if (mode === "product-resources") {
    return <Reveal className="product-band product-resources">
      <div className="site-container">
        <Photo url={image} />
        <div><h2>{title}</h2>
          {links.map(({ href }) => <Action key={href} href={href} className="product-cta">
            Browse downloads
          </Action>)}
        </div>
      </div>
    </Reveal>;
  }
  return title ? <section className="product-band"><div className="site-container">
    <h2>{title}</h2>{text.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
  </div></section> : null;
}

export function Products({ page }: { page: Page }) {
  const features = page.sections.filter((block) => block.mode === "product-feature");
  const models = page.sections.filter((block) => block.mode === "product-models");
  return <div className="products-page">
    <section className="products-video" aria-labelledby="products-title">
      <h1 id="products-title" className="sr-only">{page.title}</h1>
      <Film image={page.banner.image} video={page.banner.video} eager />
      <a href="#featured-modules" className="products-video-jump">
        Explore modules <ArrowDown size={16} aria-hidden />
      </a>
    </section>

    <nav className="product-jumpbar" aria-label="On this page">
      <div className="site-container">
        <a href="#featured-modules">Featured modules</a>
        <a href="#product-models">Module lineup</a>
        <a href="#product-series">Product series</a>
        <a href="#certifications">Certifications</a>
        <a href="#product-stories">Success stories</a>
      </div>
    </nav>

    <section className="product-band site-container" id="featured-modules">
      <h2>Featured modules</h2>
      <div className="product-feature-stack">
        {features.map((block) => <ProductSection key={block.title} block={block} />)}
      </div>
    </section>

    <section className="product-band product-lineup" id="product-models">
      <h2 className="site-container">Module lineup</h2>
      {models.map((block) => <ProductSection key={block.title} block={block} />)}
    </section>

    {page.sections.filter((block) => !features.includes(block) && !models.includes(block))
      .map((block) => <ProductSection key={block.title} block={block} />)}
  </div>;
}

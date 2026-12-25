"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, MessageSquareText } from "lucide-react";
import { home, destination, type Block } from "./content";
import { Action, Carousel, Film, Metric, Photo, Reveal, SolarPhilosophy } from "./Primitives";
import "./demo.css";

const metrics = [
  ["NO.1", "Global perovskite solar cell invention patent ranking"],
  ["NO.1", "210mm module global shipments"],
  ["39", "2011–2025 World records for PV cell efficiency & module output"],
  ["180+", "Countries"],
  ["70+", "Employees From 70 Countries"],
];

function FeatureCards({ items, service = false }: {
  items: Block["items"]; service?: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  return <div className={`home-feature-cards ${service ? "home-service-cards" : ""}`}>
    {items.map((item, i) => {
      const expanded = selected === i;
      return <div key={item.title} className={expanded ? "home-feature-card is-expanded" : "home-feature-card"}>
        <button type="button" aria-expanded={expanded}
          onClick={() => setSelected(expanded ? null : i)}>
          <Photo url={item.image} />
          <span>{item.title}</span>
        </button>
        <div className="home-feature-detail" aria-hidden={!expanded}>
          <p>{item.text}</p>
        </div>
      </div>;
    })}
  </div>;
}

function Feature({ block, quality = false }: { block: Block; quality?: boolean }) {
  const headline = quality ? block.text[0] : block.title;
  const description = block.text.slice(1).join(" ");
  return <Reveal className="home-feature">
    {quality && <div className="home-wrap home-heading"><h2>{block.title}</h2></div>}
    <div className="home-feature-stage">
      <div className="home-feature-copy home-wrap">
        {quality ? <h3>{headline}</h3> : <h2>{headline}</h2>}
        <p>{description}</p>
      </div>
      <div className="home-feature-media"><Film image={block.image} video={block.video} /></div>
    </div>
    <div className="home-wrap home-feature-bottom">
      <FeatureCards items={block.items} />
      <Action href={block.links[0].href}>Learn More</Action>
    </div>
  </Reveal>;
}

function Service() {
  const block = home.service;
  const headline = "Trinasolar Delivers A Superior Service Experience";
  const description = block.text[0].replace(/^Trinasolar delivers a superior service experience\s*/i, "");
  return <Reveal className="home-section home-service">
    <div className="home-wrap">
      <h2 className="home-heading">{block.title}</h2>
      <div className="home-service-grid">
        <div className="home-service-story">
          <div className="home-service-media"><Film image={block.image} video={block.video} /></div>
          <div className="home-service-copy">
            <h3>{headline}</h3>
            <p>{description}</p>
            <Action href={block.links[0].href}>Learn More</Action>
          </div>
        </div>
        <FeatureCards items={block.items} service />
      </div>
    </div>
  </Reveal>;
}

export function Home() {
  const [newsIndex, setNewsIndex] = useState(0);
  return <>
    <section className="home-hero" aria-labelledby="home-title">
      <div className="home-hero-media"><Film {...home.hero} eager /></div>
      <div className="home-hero-copy home-wrap">
        <h1 id="home-title">Smart Energy<span>Powering a Net-zero Future</span></h1>
      </div>
    </section>
    <Reveal className="home-section home-about" id="about">
      <div className="home-wrap home-about-grid">
        <div className="home-about-copy">
          <h2 className="home-heading">{home.about.title}</h2>
          <p>{home.about.text}</p>
          <Action href="/template-demo/trinasolar-energy-v1/en/about-us/">Learn More</Action>
        </div>
        <div className="home-metrics">{metrics.map(([value, label]) =>
          <Metric key={label} value={value} label={label} />)}</div>
      </div>
    </Reveal>
    <Feature block={home.innovation} />
    <Reveal className="home-products">
      <div className="home-wrap home-heading"><h2>Products</h2></div>
      <div className="home-product-grid">{home.products.map((card) =>
        <a className="home-product" key={card.title} href={destination(card.links[0].href)}>
          <Photo url={card.image} />
          <div className="home-product-copy">
            <h3>{card.title}<ArrowUpRight size={18} aria-hidden /></h3>
            <p>{card.text}</p>
          </div>
        </a>)}</div>
    </Reveal>
    <Reveal className="home-section home-stories">
      <div className="home-wrap">
        <h2 className="home-heading">Success Stories</h2>
        <Carousel label="Success stories" autoplay items={home.stories.map((item) => ({
          ...item, video: "", links: [{ href: item.path, title: "Learn More" }],
        }))} />
      </div>
    </Reveal>
    <Feature block={home.quality} quality />
    <Service />
    <SolarPhilosophy content={home.solar} href="/template-demo/trinasolar-energy-v1/en/development/" />
    <Reveal className="home-section home-news">
      <div className="home-wrap">
        <h2 className="home-heading">Latest News</h2>
        <div className="news-spotlight">
          <a key={newsIndex} className="news-image" href={destination(home.news[newsIndex].path)}>
            <Photo url={home.news[newsIndex].image} alt={home.news[newsIndex].title} />
          </a>
          <div className="home-news-list">
            {home.news.map((item, i) => <article key={item.path}
              onPointerEnter={(event) => { if (event.pointerType === "mouse") setNewsIndex(i); }}
              onFocus={() => setNewsIndex(i)}>
              <h3><a href={destination(item.path)}>{item.title}</a></h3>
              <p className="excerpt">{item.text}</p>
              <button type="button" className="home-news-date" aria-pressed={newsIndex === i}
                aria-label={`Show image for ${item.title}`} onClick={() => setNewsIndex(i)}>{item.date}</button>
            </article>)}
            <Action href="/template-demo/trinasolar-energy-v1/en/press-releases/">Learn More</Action>
          </div>
        </div>
      </div>
    </Reveal>
    <Link className="home-contact" href="/template-demo/trinasolar-energy-v1/en/contact-us/" aria-label="Contact us">
      <MessageSquareText size={19} aria-hidden /> <span>Contact</span>
    </Link>
  </>;
}

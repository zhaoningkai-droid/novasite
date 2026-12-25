"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, Check, ChevronLeft,
  ChevronRight, Mail, Search } from "lucide-react";
import { articles, asset, destination, downloads, listings, pages,
  type Article, type Block, type Page } from "./content";
import { Action, Carousel, Film, Hero, Metric, Photo, Reveal, SolarPhilosophy } from "./Primitives";

const listingPaths: Record<string, string> = {
  news: "/template-demo/trinasolar-energy-v1/en/press-releases/",
  blog: "/template-demo/trinasolar-energy-v1/en/Trinasolar-Blog/",
  stories: "/template-demo/trinasolar-energy-v1/en/success-stories/",
  podcast: "/template-demo/trinasolar-energy-v1/en/trina-talks-podcast/",
  "esg-news": "/template-demo/trinasolar-energy-v1/en/esg-news/",
};

const categories = ["Utility", "C&I", "Residential", "Storage", "Environmental", "Governance"];
const months = Array.from({ length: 12 }, (_, i) =>
  new Date(2000, i, 1).toLocaleString("en-US", { month: "long" }));

const policyCopy: Record<"legal" | "privacy", { title: string; text: string }[]> = {
  privacy: [
    { title: "Private Policy", text: "Trinasolar issues this privacy policy as its commitment to protecting the privacy of every individual or company. This statement outlines the policy used to protect personal information provided when visiting this site." },
    { title: "Information Collection", text: "We may ask you to provide identifiable and background information to make your visit more convenient or to provide services after your visit. You may choose not to submit confidential data. We may collect visitor domain names and use cookies to measure navigation, improve the site and understand the effectiveness of the website experience." },
    { title: "Information Use", text: "Personal information can help us make the website more relevant, communicate with you, assist with product purchases and provide access to limited-entry areas. Information may be stored and processed where Trinasolar or its affiliates operate; submitting it may involve transfer outside your home country." },
    { title: "Information Security", text: "The site manages and protects the personal data you provide. Personal information is kept confidential unless you clearly agree to disclose it. Trinasolar does not sell your personal information to third parties." },
    { title: "Links to Other Sites", text: "This website contains links to other sites. Trinasolar is not responsible for their information collection, privacy practices or content." },
    { title: "Changes to this Policy", text: "Please review this privacy policy periodically for changes." },
  ],
  legal: [
    { title: "Legal Statement", text: "The information and materials on this website are provided by Trina Solar Co., Ltd. for informational purposes. By accessing the site or downloading materials, you agree to the terms and conditions stated here and elsewhere on the site." },
    { title: "Restrictions", text: "This website and linked websites are intended for lawful use. You may access its content for personal, non-commercial purposes. Unauthorized copying, display, mirroring or other use may violate applicable laws. Trinasolar may reject or terminate access, or modify, suspend or discontinue the website or its contents without notice." },
    { title: "Intellectual Property Rights", text: "Website content is protected by copyright, trademark, patent and other proprietary-rights laws. Rights in data, text, diagrams, images, audio and video belong to Trinasolar or related parties. Access does not grant a license to Trinasolar or third-party intellectual property." },
    { title: "Disclaimer", text: "Trinasolar works to provide secure, accurate and complete information, but some content may be outdated or contain errors. Materials and services are provided as is, without express, implied or statutory warranties to the fullest extent permitted by law." },
    { title: "Limitation of Liability", text: "To the extent permitted by law, Trinasolar is not liable for direct, indirect, special or consequential damages, losses or expenses connected with this website, linked websites, service interruption, errors, viruses or system failure." },
    { title: "No Client Relationship", text: "Accessing this website does not establish a client, advisory, fiduciary or professional relationship with Trinasolar or another person." },
    { title: "Links to Other Websites", text: "Third-party links are offered for convenience. Linked sites are outside Trinasolar's control and are accessed at your own risk. Trinasolar does not endorse their information, materials, products or services." },
    { title: "Governing Law", text: "Matters relating to this website are governed by the laws of the People's Republic of China, and related litigation is subject to the jurisdiction of the courts in Changzhou, Jiangsu Province." },
    { title: "Safe Harbor Statement", text: "Words such as expect, anticipate, estimate, forecast, objective, plan and goal may identify forward-looking statements. Actual results may differ materially because of important risk factors described in Trinasolar filings." },
  ],
};

function linkText(value: string) {
  return value.replace(/\s*>$/, "").trim();
}

function cleanProse(value: string) {
  return value
    .replace(/\b([A-Za-z]{4,})\s+\1\b/gi, "$1")
    .replace(/\s*Learn\s+More\s*>/gi, " · ")
    .replace(/\s*·\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function isIconMedia(url: string) {
  return /icon|introduce_s2_i|buintroduce_2|logo|arrow|badge/i.test(url);
}

const KNOWN_TITLE_PREFIXES = [
  "Project Quality Assurance",
  "Trina Storage Cell",
  "Advanced Thermal Management",
  "Comprehensive Electrical Protection",
  "Structural Safety Enhancement",
];

function normalizeHeading(rawTitle: string, rawText: string[]) {
  const cleaned = cleanProse(rawTitle);
  const rest = rawText.map(cleanProse).filter(Boolean);
  if (!cleaned) return { heading: "", quote: "", paragraphs: rest };

  for (const prefix of KNOWN_TITLE_PREFIXES) {
    if (cleaned.startsWith(prefix) && cleaned.length > prefix.length + 12) {
      const tail = cleaned.slice(prefix.length).trim();
      return {
        heading: prefix,
        quote: "",
        paragraphs: tail ? [tail, ...rest.filter((p) => p !== tail)] : rest,
      };
    }
  }

  // 长段落引语（如董事长寄语）不作为巨型 h2，改用优雅引言块渲染
  if (cleaned.length > 110) {
    const quoteSig = cleaned.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 64);
    const filtered = rest.filter((p) => {
      const sig = p.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 64);
      return sig !== quoteSig && !p.includes(cleaned) && !cleaned.includes(p);
    });
    return {
      heading: "",
      quote: cleaned,
      paragraphs: filtered,
    };
  }

  return {
    heading: cleaned,
    quote: "",
    paragraphs: rest,
  };
}

function dedupeParagraphs(list: string[]) {
  const seen = new Set<string>();
  return list.filter((p) => {
    const key = p.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 72);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function Pager({ page, count, setPage }: {
  page: number; count: number; setPage: (page: number) => void;
}) {
  if (count < 2) return null;
  return <nav className="pager" aria-label="Pagination">
    <button aria-label="Previous page" type="button" disabled={page === 1}
      onClick={() => setPage(page - 1)}><ChevronLeft size={19} /></button>
    {Array.from({ length: count }, (_, i) => <button key={i} type="button"
      aria-current={i + 1 === page ? "page" : undefined} onClick={() => setPage(i + 1)}>{i + 1}</button>)}
    <button aria-label="Next page" type="button" disabled={page === count}
      onClick={() => setPage(page + 1)}><ChevronRight size={19} /></button>
  </nav>;
}

function Filter({ label, value, values, onChange }: {
  label: string; value: string; values: string[]; onChange: (value: string) => void;
}) {
  return <label className="filter">{label}
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">All</option>
      {values.map((item) => <option key={item}>{item}</option>)}
    </select>
  </label>;
}

function FeatureTabs({ block }: { block: Block }) {
  const [active, setActive] = useState(0);
  const current = block.items[active];
  return <Reveal className="section feature-tabs-section">
    <div className="site-container">
      <p className="section-kicker">Performance</p>
      <h2>{block.title}</h2>
      <div className="feature-tabs" role="tablist" aria-label={block.title}>
        {block.items.map((item, index) => <button key={item.title} type="button" role="tab"
          aria-selected={active === index} onClick={() => setActive(index)}>
          <span>{String(index + 1).padStart(2, "0")}</span>{item.title}
        </button>)}
      </div>
      {current && <div className="feature-tab-panel" role="tabpanel">
        {(asset(current.image) || asset(current.video)) && <div className="feature-tab-media">
          <Film {...current} />
        </div>}
        <div><p className="section-kicker">{String(active + 1).padStart(2, "0")}</p>
          <h3>{current.title}</h3>{current.text && <p>{current.text}</p>}
          {current.links.map((link) => <Action key={link.href} href={link.href}>{linkText(link.title)}</Action>)}
        </div>
      </div>}
    </div>
  </Reveal>;
}

function ContentRail({ block }: { block: Block }) {
  const rail = useRef<HTMLDivElement>(null);
  const title = block.title.trim();
  return <>
    <div className="content-rail" ref={rail} role="list" aria-label={title || "Highlights"}>
      {block.items.map((item, itemIndex) => {
        const parsed = normalizeHeading(item.title, item.text ? [item.text] : []);
        const displayTitle = parsed.heading || (parsed.quote ? parsed.quote.slice(0, 72).replace(/\s+\S*$/, "…") : "");
        const displayBody = parsed.paragraphs[0] || (parsed.quote && parsed.quote.length > 72 ? parsed.quote : "");
        const iconOnly = isIconMedia(item.image);
        return <article className="rail-card" role="listitem"
          key={`${item.title}-${itemIndex}`}>
          {(asset(item.image) || asset(item.video)) && <div className={iconOnly ? "rail-card-media is-icon-media" : "rail-card-media"}><Film {...item} /></div>}
          <div className="rail-card-copy"><span>{String(itemIndex + 1).padStart(2, "0")}</span>
            {displayTitle && <h3>{displayTitle}</h3>}{displayBody && <p>{displayBody}</p>}
            {item.links.map((link) => <Action key={link.href} href={link.href}>{linkText(link.title)}</Action>)}
          </div>
        </article>;
      })}
    </div>
    {block.items.length > 1 && <div className="rail-controls">
      <button type="button" aria-label={`Previous ${title || "items"}`} onClick={() =>
        rail.current?.scrollBy({ left: -rail.current.clientWidth * .72, behavior: "smooth" })}>
        <ArrowLeft size={20} />
      </button>
      <button type="button" aria-label={`Next ${title || "items"}`} onClick={() =>
        rail.current?.scrollBy({ left: rail.current.clientWidth * .72, behavior: "smooth" })}>
        <ArrowRight size={20} />
      </button>
    </div>}
  </>;
}

function SectionBlock({ block, index, pageKey }: { block: Block; index: number; pageKey: string }) {
  const normalized = normalizeHeading(block.title, block.text);
  const title = normalized.heading;
  const quote = normalized.quote;
  const cleanText = dedupeParagraphs(normalized.paragraphs);
  const primary = block.links.filter((link) => linkText(link.title));
  const media = Boolean(asset(block.image) || asset(block.video));
  const isStory = /success stories|prominent projects/i.test(title);
  const isCertification = /certification|honors/i.test(title);
  const isAdvantage = /advantage|features|quality is a habit/i.test(title);
  const isProductSeries = /product series|more products|perc series/i.test(title);
  if (block.mode === "slides" && block.items.length > 1 && isAdvantage) {
    return <FeatureTabs block={{ ...block, title: title || block.title, text: cleanText }} />;
  }
  if (block.mode === "solar") {
    return <SolarPhilosophy content={{
      title,
      text: cleanText.join(" "),
      image: block.image,
      mobileImage: block.mobileImage,
      items: block.items.map((item) => ({ ...item, letter: item.letter ?? item.title.charAt(0) })),
    }} />;
  }
  if (block.mode === "slides" && block.items.length > 0 && isStory) {
    return <Reveal className="section story-section soft-panel">
      <div className="site-container">
        <p className="section-kicker">Projects</p>
        {title && <h2>{title}</h2>}
        {cleanText.map((p) => <p className="reading-width" key={p}>{p}</p>)}
        <Carousel label={title || "Gallery"} items={block.items} mouseDrag />
        {primary.map((link) =>
          <Action href={link.href} key={link.href}>{linkText(link.title)}</Action>)}
      </div>
    </Reveal>;
  }
  if (block.mode === "slides" && block.items.length > 0) {
    return <Reveal className={`section content-rail-section ${isCertification ? "certification-section" : ""}
      ${isProductSeries ? "product-series-section" : ""}`}>
      <div className="site-container">
        <p className="section-kicker">{isCertification ? "Recognition" : isProductSeries ? "Explore" : "Highlights"}</p>
        {title && <h2>{title}</h2>}
        {cleanText.map((p) => <p className="reading-width" key={p}>{p}</p>)}
        <ContentRail block={block} />
        {primary.map((link) => <Action href={link.href} key={link.href}>{linkText(link.title)}</Action>)}
      </div>
    </Reveal>;
  }
  if (block.items.length > 0) {
    return <Reveal className={`section card-section page-${pageKey}`}>
      <div className="site-container">
        <p className="section-kicker">Our approach</p>
        {title && <h2>{title}</h2>}
        {cleanText.map((p) => <p className="reading-width" key={p}>{p}</p>)}
        <div className="tile-grid interior-card-grid" data-count={block.items.length}>
          {block.items.map((item, i) => {
            const parsedItem = normalizeHeading(item.title, item.text ? [item.text] : []);
            const itemTitle = parsedItem.heading || (parsedItem.quote ? parsedItem.quote.slice(0, 68).replace(/\s+\S*$/, "…") : "");
            const itemDesc = parsedItem.paragraphs[0] || (parsedItem.quote && parsedItem.quote.length > 68 ? parsedItem.quote : "");
            const singleLink = item.links.length === 1 ? item.links[0] : undefined;
            const hasMedia = Boolean(asset(item.image) || asset(item.video));
            const iconMedia = isIconMedia(item.image);
            const revealSummary = singleLink && itemTitle && itemDesc && !iconMedia;
            return <article className={revealSummary ? "tile interior-card has-summary" : "tile interior-card"}
              key={item.title + i}>
              {hasMedia && <div className={iconMedia ? "tile-media is-icon-media" : "tile-media"}><Film {...item} /></div>}
              {(itemTitle || itemDesc || item.links.length > 0) && <div className="tile-pad">
                {itemTitle && <h3>{itemTitle}</h3>}
                {itemDesc && <p className="interior-card-description">{itemDesc}</p>}
                {item.links.map((link) => (
                  <Action href={link.href} key={link.href}
                    className={singleLink && !item.video ? "interior-card-link" : ""}>
                    {linkText(link.title)}
                    {link.title === "View product" && <span className="sr-only"> {itemTitle}</span>}
                  </Action>
                ))}
              </div>}
            </article>;
          })}
        </div>
        {primary.map((link) => <Action href={link.href} key={link.href}>{linkText(link.title)}</Action>)}
      </div>
    </Reveal>;
  }
  if (!title && !quote && !media && !cleanText.length && !primary.length) return null;
  const description = dedupeParagraphs(cleanText.map((p) => title && p.startsWith(title) ?
    p.slice(title.length).trim() : p).filter((p) => p && p !== title));
  if (!media && !quote && !description.length && !primary.length) return null;
  const iconMedia = isIconMedia(block.image);
  return <Reveal className={`section split-section split-${index % 2 ? "reverse" : "forward"}`}>
    <div className={`site-container block-content ${media ? "with-media" : ""}`}>
      <div className="block-copy">
        {(title || quote) && <p className="section-kicker">{quote ? "Leadership Message" : String(index + 1).padStart(2, "0")}</p>}
        {title && <h2>{title}</h2>}
        {quote && <blockquote className="editorial-quote">{quote}</blockquote>}
        {description.map((p) => <p key={p}>{p}</p>)}
        {primary.map((link) => <Action href={link.href} key={link.href}>{linkText(link.title)}</Action>)}
      </div>
      {media && <div className={iconMedia ? "block-media is-icon-media" : "block-media"}><Film {...block} /></div>}
    </div>
  </Reveal>;
}

function PageHero({ page }: { page: Page }) {
  const { banner, key, title } = page;
  const heroTitle = key === "quality" ? "Quality Advantage" : title;
  let detail = cleanProse(banner.text[0] ?? "");
  if (detail.startsWith(title)) detail = detail.slice(title.length).trim();
  if (detail.length > 280 || banner.metrics?.length) detail = "";
  const cinematic = Boolean(asset(banner.video));
  const detailPage = key.startsWith("products-detail-") || key === "n-445w-tsm-ne09rh-05";
  if (detailPage) return <section className="detail-hero">
    <div className="site-container detail-hero-grid">
      <div className="detail-hero-media"><Film image={banner.image} video={banner.video} eager /></div>
      <div className="detail-hero-copy"><p className="section-kicker">PV module</p><h1>{title}</h1>
        {detail && <p>{detail}</p>}
        {banner.links.map((link) => <Action key={link.href} href={link.href}>{linkText(link.title)}</Action>)}
      </div>
    </div>
    {Boolean(banner.metrics?.length) && <div className="site-container metric-grid detail-specs">
      {banner.metrics?.map((item) => <Metric key={item.label} {...item} />)}
    </div>}
  </section>;
  if (cinematic) return <section className="cinematic-hero">
    <h1 className="sr-only">{title}</h1>
    <div className="cinematic-media"><Film image={banner.image} video={banner.video} eager /></div>
    <a className="cinematic-scroll" href="#page-sections"><span>{title}</span><ArrowDown size={18} /></a>
  </section>;
  return <Hero title={heroTitle} detail={detail} image={banner.image} video={banner.video} />;
}

function Listing({ kind }: { kind: string }) {
  const source = listings[kind] ?? [];
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [category, setCategory] = useState("");
  const [product, setProduct] = useState("");
  const [page, setPage] = useState(1);
  const years = [...new Set(source.flatMap((item) => item.date.match(/\b20\d\d\b/g) ?? []))].sort().reverse();
  const showDates = kind === "news" || kind === "blog" || kind === "esg-news";
  const productLine = (item: Article) => {
    if (/Elementa\s*3/i.test(item.title + item.text)) return "Elementa 3";
    return item.category === "Storage" ? "Elementa" : "PV Module";
  };
  const availableProducts = [...new Set(source.map(productLine))];
  const availableCategories = categories.filter((item) =>
    source.some((entry) => entry.category === item));
  const results = source.filter((item) => (!year || item.date.includes(year)) &&
    (!month || item.date.startsWith(month)) && (!category || item.category === category) &&
    (!product || productLine(item) === product));
  function change(set: (value: string) => void) {
    return (value: string) => { set(value); setPage(1); };
  }
  const size = 6;
  const visible = results.slice((page - 1) * size, page * size);
  const featured = showDates ? visible[0] : undefined;
  const remaining = featured ? visible.slice(1) : visible;
  return <section className="section" id="results">
    <div className="site-container">
      <div className="section-heading"><h2>{kind === "news" ? "News list" : kind === "esg-news" ? "ESG news list" : kind === "blog" ? "Blogs" :
        kind === "podcast" ? "Episodes" : "Project stories"}</h2></div>
      {kind !== "podcast" && <div className="filters">
        {showDates && <>
          <Filter label="Year" value={year} values={years} onChange={change(setYear)} />
          <Filter label="Month" value={month} values={months} onChange={change(setMonth)} />
        </>}
        <Filter label={showDates ? "Category" : "Scenario"} value={category} values={availableCategories}
          onChange={change(setCategory)} />
        {kind === "stories" && <Filter label="Product line" value={product}
          values={availableProducts}
          onChange={change(setProduct)} />}
        {(year || month || category || product) && <button className="reset-button" type="button"
          onClick={() => {setYear(""); setMonth(""); setCategory(""); setProduct(""); setPage(1);}}>Clear filters</button>}
      </div>}
      <p className="results-label" role="status">{results.length} {results.length === 1 ? "result" : "results"}</p>
      {results.length === 0 && <p className="empty">No items match the current filters.</p>}
      {featured && <article className="listing-featured">
        {asset(featured.image) && <a className="listing-featured-media" href={destination(featured.path || featured.href)}>
          <Photo url={featured.image} alt={featured.title} /></a>}
        <div><p className="article-date">{featured.date}</p><h3><a href={destination(featured.path || featured.href)}>
          {featured.title}</a></h3>{featured.text && <p>{featured.text}</p>}
          <Action href={featured.path || featured.href}>Read article</Action></div>
      </article>}
      <div className={showDates ? "news-list" : "tile-grid"}>
        {remaining.map((item) =>
          <article key={item.path || item.href} className={showDates ? "list-entry" : "tile"}>
            {!showDates && asset(item.image) && <a className="tile-media" href={destination(item.path || item.href)}>
              <Photo url={item.image} alt={item.title} /></a>}
            <div className="tile-pad">
              {item.date && <p className="article-date">{item.date}</p>}
              <h3><a href={destination(item.path || item.href)}>{item.title}</a></h3>
              {!showDates && item.text && <p className="excerpt">{item.text}</p>}
            </div>
            {showDates && <a className="list-entry-icon" aria-label={`Read ${item.title}`}
              href={destination(item.path)}><ArrowRight size={21} /></a>}
          </article>)}
      </div>
      <Pager page={page} count={Math.ceil(results.length / size)} setPage={setPage} />
    </div>
  </section>;
}

function DownloadCenter({ reports }: { reports: boolean }) {
  const [category, setCategory] = useState(reports ? "Reports" : "");
  const [kind, setKind] = useState("");
  const [year, setYear] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const source = downloads.filter((item) => !category || item.category === category);
  const result = source.filter((item) => (!kind || item.kind === kind) && (!year || item.year === year) &&
    item.title.toLowerCase().includes(query.trim().toLowerCase()));
  const size = 6;
  const kinds = [...new Set(source.map((item) => item.kind))].sort();
  const years = [...new Set(source.map((item) => item.year).filter(Boolean))].sort().reverse();
  return <section className="section">
    <div className="site-container">
      <h2>Document category</h2>
      <div className="download-filters">
        <div className="chip-list" aria-label="Document category">
          {["", "PV Module", "TrinaTracker", "Trina Storage", "Reports"].map((key) =>
            <button key={key} aria-pressed={category === key} type="button" onClick={() => {
              setCategory(key); setKind(""); setYear(""); setPage(1);
              history.replaceState(null, "", key === "Reports" ? "?v=Reports" : "/template-demo/trinasolar-energy-v1/en/download/");
            }}>{key || "All documents"}</button>)}
        </div>
        <div className="filters">
          <Filter label="Asset type" value={kind} values={kinds}
            onChange={(value) => {setKind(value); setPage(1);}} />
          <Filter label="Year" value={year} values={years}
            onChange={(value) => {setYear(value); setPage(1);}} />
          <label className="filter query-filter">Search documents
            <input type="search" placeholder="Model or document name" value={query}
              onChange={(event) => {setQuery(event.target.value); setPage(1);}} />
          </label>
        </div>
      </div>
      <p className="results-label" role="status">{result.length} {result.length === 1 ? "document" : "documents"}</p>
      {!result.length && <p className="empty">No documents match the current filters.</p>}
      <ul className="downloads">{result.slice((page - 1) * size, page * size).map((file) => {
        const local = asset(file.href);
        return <li key={file.href}>
          <div><strong>{file.title}</strong><p>{file.category} · {file.kind}</p></div>
          <a className="action" href={local || file.href} download={local ? true : undefined}
            target={local ? undefined : "_blank"} rel="noopener noreferrer"
            aria-label={`Download ${file.title}`}><ArrowDownToLine size={18} /> PDF</a>
        </li>;
      })}</ul>
      <Pager page={page} count={Math.ceil(result.length / size)} setPage={setPage} />
    </div>
  </section>;
}

function Contact() {
  const [saved, setSaved] = useState(false);
  return <section className="section">
    <div className="site-container contact-grid">
      <div><h2>Ready to collaborate?</h2>
        <p>Tell us about your solar module, tracker, energy storage, or smart energy solution requirements.</p>
        <p><a className="action" href="tel:+18006967114">+1 800 696 7114</a></p>
        <a className="action" href="https://www.trinasolar.com/en-glb/contact-us/">Official contact page <ArrowRight size={17} /></a>
      </div>
      <form className="contact-form" onSubmit={(event) => {
        event.preventDefault();
        setSaved(true);
      }} onChange={() => setSaved(false)}>
        <p className="form-note">Local demonstration. Form entries stay on this page.</p>
        <div className="form-pair">
          <label>Business line<select name="businessLine" required defaultValue="">
            <option value="" disabled>Select business line</option>
            <option>PV Module</option>
            <option>TrinaTracker</option>
            <option>Trina Storage</option>
            <option>Smart Energy Solutions</option>
          </select></label>
          <label>Project type<select name="projectType" required defaultValue="">
            <option value="" disabled>Select project scale</option>
            <option>Utility (&gt;20MW)</option>
            <option>Commercial &amp; Industrial (&lt;20MW)</option>
            <option>Residential / Distribution</option>
          </select></label>
        </div>
        <div className="form-pair"><label>First name<input name="firstName" autoComplete="given-name" required /></label>
          <label>Last name<input name="lastName" autoComplete="family-name" required /></label></div>
        <div className="form-pair"><label>Work email<input name="email" type="email" autoComplete="email" required /></label>
          <label>Phone number<input name="phone" type="tel" autoComplete="tel" /></label></div>
        <div className="form-pair"><label>Company name<input name="company" autoComplete="organization" required /></label>
          <label>Country / region<input name="region" autoComplete="country-name" required /></label></div>
        <label>Business activity<select name="activity" required defaultValue="">
          <option value="" disabled>Select your role</option>
          <option>EPC / Developer</option>
          <option>PV Distributor</option>
          <option>Installer</option>
          <option>Utility / IPP</option>
          <option>Investor / Consultant</option>
        </select></label>
        <label>Nature of inquiry<textarea name="message" rows={5} required /></label>
        <button type="submit" className="action"><Mail size={17} /> Submit inquiry</button>
        {saved && <p className="form-feedback" role="status"><Check size={17} /> Form verified. No inquiry was sent.</p>}
      </form>
    </div>
  </section>;
}

function PolicyContent({ kind }: { kind: "legal" | "privacy" }) {
  return <section className="section policy-section"><div className="site-container policy-layout">
    <nav aria-label="On this page"><p className="section-kicker">On this page</p>
      {policyCopy[kind].map((item) => <a key={item.title} href={`#${item.title.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
        {item.title}</a>)}
    </nav>
    <div className="policy-copy">
      {policyCopy[kind].map((item) => <section key={item.title}
        id={item.title.toLowerCase().replace(/[^a-z]+/g, "-")}>
        <h2>{item.title}</h2><p>{item.text}</p>
      </section>)}
      <a className="action" href={kind === "privacy" ? "https://www.trinasolar.com/template-demo/trinasolar-energy-v1/en/private-policy/" :
        "https://www.trinasolar.com/template-demo/trinasolar-energy-v1/en/legal-statement/"}>View source statement <ArrowRight size={17} /></a>
    </div>
  </div></section>;
}

export function Interior({ page, reports = false }: { page: Page; reports?: boolean }) {
  const { banner, key } = page;
  const showContact = key === "contact";
  const policy = key === "privacy" || key === "legal";
  const detailPage = key.startsWith("products-detail-") || key === "n-445w-tsm-ne09rh-05";
  return <div className={`interior-page interior-page-${key}`}>
    <PageHero page={page} />
    {!detailPage && Boolean(banner.metrics?.length) && <div className="site-container metric-grid specs">
      {banner.metrics?.map((item) => <Metric key={item.label} {...item} />)}
    </div>}
    <div id="page-sections">
    {key.startsWith("where-to-buy-") && key !== "where-to-buy-residential" &&
      <section className="section"><div className="site-container"><h2>Distributor map</h2>
        <a className="action" href={`https://www.trinasolar.com/template-demo/trinasolar-energy-v1/en/${key}/`}>Open official map <ArrowRight size={17} /></a>
      </div></section>}
    {banner.links.length > 0 && <div className="site-container hero-actions">
      {banner.links.map((x) => <Action href={x.href} key={x.href}>{linkText(x.title)}</Action>)}
    </div>}
    {policy && <PolicyContent kind={key as "legal" | "privacy"} />}
    {page.sections.map((block, i) => <SectionBlock key={i} block={block} index={i} pageKey={key} />)}
    {key in listings && <Listing key={key} kind={key} />}
    {key === "downloads" && <DownloadCenter reports={reports} />}
    {showContact && <Contact />}
    </div>
  </div>;
}

export function ArticlePage({ article }: { article: Article }) {
  const related = Object.values(articles).filter((entry) =>
    entry.kind === article.kind && entry.path !== article.path).slice(0, 3);
  const sourceHref = article.href || `https://www.trinasolar.com${article.path}`;
  return <>
    <Hero title={article.title} detail={article.date} image={article.image} video="" article />
    <article className="section">
      <div className="article-content site-container">
        <a className="back-link" href={listingPaths[article.kind]}><ArrowLeft size={17} /> Back to listing</a>
        {article.text && <p className="article-lead">{article.text}</p>}
        {(article.body ?? []).filter((paragraph) => paragraph !== article.text)
          .map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        <a className="action external-source" href={sourceHref}>
          Read on the source site <ArrowRight size={17} />
        </a>
      </div>
    </article>
    {related.length > 0 && <section className="section soft-panel"><div className="site-container">
      <h2>Related {article.kind === "podcast" ? "episodes" : "articles"}</h2>
      <div className="news-list">{related.map((item) =>
        <a className="list-entry" key={item.path} href={destination(item.path || item.href)}>
          <div className="tile-pad"><h3>{item.title}</h3></div><ArrowRight size={20} /></a>)}
      </div>
    </div></section>}
  </>;
}

export function SearchPage({ query }: { query: string }) {
  const term = query.trim().toLowerCase();
  const entries = [
    ...Object.entries(pages).map(([path, item]) => ({ path, title: item.title, detail: item.banner.text[0] ?? "" })),
    ...Object.values(articles).map((item) => ({ path: item.path, title: item.title, detail: item.text })),
  ];
  const words = term.split(/\s+/).filter(Boolean);
  const results = words.length ? entries.filter((item) =>
    words.every((word) => `${item.title} ${item.path} ${item.detail}`.toLowerCase().includes(word))) : [];
  return <>
    <Hero title="Search" image="" video="" />
    <section className="section"><div className="site-container">
      <form className="search-form" action="/template-demo/trinasolar-energy-v1/en/search/" method="get">
        <label className="sr-only" htmlFor="result-query">Search the site</label>
        <input id="result-query" type="search" name="q" defaultValue={query} required />
        <button className="action" type="submit"><Search size={17} /> Search</button>
      </form>
      <p role="status" className="results-label">{term ? `${results.length} results` : "Enter a search term."}</p>
      {term && results.length === 0 && <p className="empty">No pages match this search.</p>}
      <div className="news-list">{results.map((item) => <a href={destination(item.path)}
        key={item.path} className="list-entry"><div className="tile-pad">
          <h3>{item.title}</h3>{item.detail && <p className="excerpt">{item.detail}</p>}</div>
        <ArrowRight size={20} /></a>)}</div>
    </div></section>
  </>;
}

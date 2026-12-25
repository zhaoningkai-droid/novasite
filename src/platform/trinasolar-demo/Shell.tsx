"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowUp, ArrowUpRight, ChevronDown, Globe2, Menu, Search, X } from "lucide-react";
import { destination, navigation } from "./content";
import { Photo } from "./Primitives";

const regionGroups: { label: string; items: [string, string][] }[] = [
  { label: "Global", items: [["Global (English)", "en-glb"]] },
  { label: "CHINA", items: [["China (中文)", "cn"]] },
  { label: "APAC", items: [["Asia Pacific", "en-apac"], ["Australia", "au"], ["Japan", "jp"]] },
  { label: "MEA", items: [
    ["Middle East and Africa", "en-mea"],
    ["Afrique Francophone", "fr-mea"],
    ["الشرق الاوسط وأفريقيا", "ar-mea"],
    ["South Africa", "en-za"],
  ]},
  { label: "Europe", items: [
    ["Europe (EN)", "eu"],
    ["Deutschland / Schweiz / Österreich", "de"],
    ["France / Suisse / Belgique", "fr"],
    ["España", "es"],
    ["Italia", "it"],
    ["Polska", "pl"],
  ]},
  { label: "NA", items: [["America", "us"]] },
  { label: "LAC", items: [["América Latina", "lac"], ["Brasil", "br"]] },
];

const socialLinks = [
  ["Trinahub","https://hub.trinasolar.com/landing-page"],
  ["Facebook","https://www.facebook.com/Trinasolar"],
  ["X","https://x.com/TrinaSolarUS"],
  ["LinkedIn","https://www.linkedin.com/company/trina-solar/"],
  ["YouTube","https://www.youtube.com/@TrinasolarUS"],
  ["Instagram","https://www.instagram.com/trinasolarusa/"],
];

const socialIconBase = "https://www-cdn.trinasolar.com/wwwstorage/public/images/us/footer/";
const socialIcons = [
  "https://www-cdn.trinasolar.com/wwwstorage/sites/17/footer_logo_logo_trinahub.png",
  ...[1, 2, 3, 4, 5].map((number) => `${socialIconBase}footer_logo_logo${number}.png`),
];

const policyLinks = [
  ["Vulnerability Security Response", "/template-demo/trinasolar-energy-v1/en/contact-us/"],
  ["Legal contacts","/template-demo/trinasolar-energy-v1/en/legal-contacts/"],
  ["Legal Statement","/template-demo/trinasolar-energy-v1/en/legal-statement/"],
  ["Privacy Policy","/template-demo/trinasolar-energy-v1/en/private-policy/"],
  ["Join Us","https://www.linkedin.com/company/trina-solar/jobs/"],
  ["Complaint & Reporting","https://audit.trinasolar.com/#/"],
];

const headerNavigation = navigation;

function Brand() {
  return <Link className="brand" href="/template-demo/trinasolar-energy-v1/en/" aria-label="Trinasolar home">
    <Image className="trina-logo" src="/sites/trinasolar/658cfa40d8-footer_logo.png" alt="Trinasolar" width={208} height={49} priority unoptimized />
  </Link>;
}

export function Header() {
  const [nav, setNav] = useState<number | null>(null);
  const [mobile, setMobile] = useState(false);
  const [dialog, setDialog] = useState<"search" | "regions" | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    if (dialog && !modal.current?.open) modal.current?.showModal();
    if (!dialog && modal.current?.open) modal.current.close();
  }, [dialog]);
  useEffect(() => {
    const lock = mobile || dialog !== null;
    const previous = document.documentElement.style.overflow;
    if (lock) document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = previous; };
  }, [mobile, dialog]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!header.current?.contains(event.target as Node)) {
        setNav(null);
        setMobile(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNav(null);
        setMobile(false);
        setDialog(null);
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    const element = header.current;
    if (!element) return;
    let lastY = Math.max(0, window.scrollY);
    let idle: ReturnType<typeof setTimeout>;
    element.dataset.scrolled = String(lastY > 8);
    function update() {
      if (!element) return;
      const y = Math.max(0, window.scrollY);
      element.dataset.scrolled = String(y > 8);
      if (Math.abs(y - lastY) < 1 && y > 8) return;
      element.dataset.scrollHidden = String(y > 8 && y > lastY);
      lastY = y;
      clearTimeout(idle);
      idle = setTimeout(() => { element.dataset.scrollHidden = "false"; }, 260);
    }
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      clearTimeout(idle);
    };
  }, []);
  return <header className="masthead" ref={header} data-menu-active={mobile || nav !== null || dialog !== null}>
    <div className="masthead-inner site-container">
      <button className="icon-button mobile-menu-button" aria-expanded={mobile} aria-label="Menu"
        type="button" onClick={() => {setMobile(!mobile); setNav(null);}}>
        {mobile ? <X size={23} /> : <Menu size={23} />}
      </button>
      <Brand />
      <nav aria-label="Primary navigation" className={mobile ? "primary-nav open" : "primary-nav"}>
        {headerNavigation.map((item, i) =>
          <div key={item.title} className="nav-section" onMouseEnter={() => { if (window.matchMedia("(min-width: 1200px)").matches) setNav(i); }} onMouseLeave={() => { if (window.matchMedia("(min-width: 1200px)").matches) setNav(null); }}>
            <div className="nav-link-row">
              <a href={item.href}>{item.title}</a>
              <button type="button" aria-label={`Open ${item.title} menu`}
                aria-expanded={nav === i} onClick={() => setNav(nav === i ? null : i)}>
                <ChevronDown size={15} />
              </button>
            </div>
            {nav === i && <div className="nav-menu">
              {item.children.map(([label,href]) => <a key={label} href={destination(href)}>{label}</a>)}
            </div>}
          </div>)}
      </nav>
      <div className="header-tools">
        <button className="icon-button" type="button" aria-label="Select region"
          onClick={() => setDialog("regions")}><Globe2 size={20} /></button>
        <button className="icon-button" type="button" aria-label="Search"
          onClick={() => setDialog("search")}><Search size={20} /></button>
      </div>
    </div>
    <dialog ref={modal} className="site-dialog" onClose={() => setDialog(null)}
      onClick={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
      {dialog && <div className="dialog-content">
        <div className="section-heading">
          <h2>{dialog === "regions" ? "Select region / language" : "Search"}</h2>
          <button className="icon-button" aria-label="Close dialog" type="button" onClick={() => setDialog(null)}><X /></button>
        </div>
        {dialog === "regions" ? <div className="region-groups">
          {regionGroups.map((group) => <section key={group.label} className="region-group">
            <h3>{group.label}</h3>
            <ul className="region-list">{group.items.map(([label,id]) =>
              <li key={id}><a href={id === "cn" ? "/cn/" : (id === "us" || id === "en-glb") ? "/template-demo/trinasolar-energy-v1/en/" : `https://www.trinasolar.com/${id}/`}>{label}</a></li>)}</ul>
          </section>)}
        </div> :
          <form className="search-form" action="/template-demo/trinasolar-energy-v1/en/search/" method="get">
            <label className="sr-only" htmlFor="site-query">Search the site</label>
            <input id="site-query" name="q" type="search" placeholder="Type In Your Search Word" required />
            <button className="action" type="submit"><Search size={17} /> Search</button>
          </form>}
      </div>}
    </dialog>
  </header>;
}

export function Footer() {
  const newsletter = "https://pages.trinasolar.com/AMERICA_EmailPreferencePage.html";
  const survey = "https://www.surveymonkey.com/r/NW898BH";

  return <footer className="site-footer home-footer">
    <div className="site-container">
      <div className="footer-top">
        <div className="footer-call">
          <Brand />
          <p>Customer Service Hotline</p>
          <a className="hotline" href="tel:+18006967114">+1 800 696 7114</a>
          <a className="footer-newsletter" href={newsletter}>
            Monthly Updates Subscription <ArrowUpRight size={15} aria-hidden />
          </a>
        </div>
        <nav className="footer-nav footer-nav-global" aria-label="Footer navigation">
          {navigation.map((item) => <div key={item.title}><h2><a href={item.href}>{item.title}</a></h2>
            <ul>{item.children.slice(0, 6).map(([title,href]) =>
              <li key={title}><a href={destination(href)}>{title}</a></li>)}</ul></div>)}
        </nav>
      </div>
      <div className="footer-connect">
        <nav className="footer-social" aria-label="Social media">
          {socialLinks.map(([title, href], index) => (
            <a key={title} href={href} aria-label={title} title={title}>
              <Photo url={socialIcons[index]} />
            </a>
          ))}
        </nav>
        <nav className="footer-legal" aria-label="Legal">
          {policyLinks.slice(0, 4).map(([title, href]) => (
            <a key={title} href={destination(href)}>{title}</a>
          ))}
        </nav>
      </div>
    </div>
    <div className="footer-utility">
      <div className="site-container">
        <nav aria-label="Additional links">
          {policyLinks.slice(4).map(([title, href]) => (
            <a key={title} href={destination(href)}>{title}<ArrowUpRight size={13} aria-hidden /></a>
          ))}
          <a href={survey}>Customer satisfaction survey</a>
          <a href="#top" className="back-top">Back to top <ArrowUp size={14} aria-hidden /></a>
        </nav>
        <p className="footer-note">&copy; Trinasolar 2026 &ndash; All Rights Reserved</p>
      </div>
    </div>
  </footer>;
}

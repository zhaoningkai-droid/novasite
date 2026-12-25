import records from "./data/content.json";
import assets from "./data/assets.json";
import { esgNewsArticles, globalDownloads, globalPages } from "./globalPages";

export type LinkItem = { title: string; href: string };
export type Media = { image: string; video: string };
export type Fact = { value: string; label: string };
export type Card = Media & {
  title: string; text: string; links: LinkItem[]; letter?: string; facts?: Fact[];
};
export type Block = Media & {
  title: string;
  text: string[];
  links: LinkItem[];
  items: Card[];
  mode: string;
  mobileImage?: string;
  metrics?: { value: string; label: string }[];
};
export type Page = { key: string; title: string; banner: Block; sections: Block[] };
export type Article = {
  path: string;
  title: string;
  image: string;
  date: string;
  text: string;
  category: string;
  kind: string;
  href: string;
  body?: string[];
  links?: LinkItem[];
};
export const pages: Record<string, Page> = { ...records.pages, ...globalPages };
export const articles: Record<string, Article> = {
  ...records.articles,
  ...Object.fromEntries(esgNewsArticles.map((item) => [item.path, item])),
};
export const listings: Record<string, Article[]> = {
  ...records.listings,
  "esg-news": esgNewsArticles,
};
export const home = records.home;
export const downloads = [...globalDownloads, ...records.downloads];
export const legacyPaths: Record<string, string> = records.legacyPaths;
export const asset = (url: string) => (assets as Record<string, string>)[url] ?? "";

const aliases: Record<string, string> = {
  "/template-demo/trinasolar-energy-v1/en/privacy-policy/": "/template-demo/trinasolar-energy-v1/en/private-policy/",
  "/template-demo/trinasolar-energy-v1/en/legal-contacts/": "/template-demo/trinasolar-energy-v1/en/legal-statement/",
  "/en-glb/": "/template-demo/trinasolar-energy-v1/en/",
  "/en-glb/module/": "/template-demo/trinasolar-energy-v1/en/products/",
  "/en-glb/VertexN/": "/template-demo/trinasolar-energy-v1/en/vertex-n-series/",
  "/en-glb/VertexSPlus/": "/template-demo/trinasolar-energy-v1/en/vertex-s-series/",
  "/en-glb/bipv-introduction/": "/template-demo/trinasolar-energy-v1/en/introduction-bipv/",
  "/en-glb/bracket-introduction/": "/template-demo/trinasolar-energy-v1/en/trinatracker/",
  "/en-glb/energy/": "/template-demo/trinasolar-energy-v1/en/trinastorage/",
  "/en-glb/Elementa2Pro/": "/template-demo/trinasolar-energy-v1/en/elementa-2-pro-platform/",
  "/en-glb/elementa2/": "/template-demo/trinasolar-energy-v1/en/elementa-2-pro-platform/",
};

export function destination(href: string) {
  if (href.startsWith("#")) return href;
  try {
    const url = new URL(href, "https://www.trinasolar.com");
    const localAsset = asset(url.href);
    if (localAsset) return localAsset;
    if (url.hostname === "www.trinasolar.com") {
      const path = url.pathname.replace(/\/?$/, "/");
      const usEquivalent = path.startsWith("/en-glb/") ? `/template-demo/trinasolar-energy-v1/en/${path.slice("/en-glb/".length)}` : path;
      const resolved = aliases[path] ?? legacyPaths[path] ?? (usEquivalent in pages || usEquivalent in articles ? usEquivalent : path);
      if (resolved in pages || resolved in articles || resolved === "/template-demo/trinasolar-energy-v1/en/search/") {
        return resolved + url.search + url.hash;
      }
    }
    return ["http:", "https:", "tel:", "mailto:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export const navigation = [
  { title: "About Trinasolar", href: "/template-demo/trinasolar-energy-v1/en/about-us/", children: [
    ["Introduction", "/template-demo/trinasolar-energy-v1/en/about-us/"],
    ["Innovation", "/template-demo/trinasolar-energy-v1/en/innovation/"],
    ["Quality", "/template-demo/trinasolar-energy-v1/en/quality/"],
    ["Newsroom", "/template-demo/trinasolar-energy-v1/en/press-releases/"],
    ["Investors", "/template-demo/trinasolar-energy-v1/en/investor/"],
    ["Downloads", "/template-demo/trinasolar-energy-v1/en/download/"],
  ]},
  { title: "Smart Energy Solutions", href: "/template-demo/trinasolar-energy-v1/en/centralized-solution/", children: [
    ["Centralized Solutions", "/template-demo/trinasolar-energy-v1/en/centralized-solution/"],
    ["Trinapower", "https://www.futrusfrance.com/en"],
    ["New Scenario Solutions", "/template-demo/trinasolar-energy-v1/en/new-solutions/"],
    ["Zero-Carbon Solutions", "https://zerocarbon.trinasolar.com/"],
    ["Success Stories", "/template-demo/trinasolar-energy-v1/en/success-stories/"],
  ]},
  { title: "PV Module", href: "/template-demo/trinasolar-energy-v1/en/products/", children: [
    ["PV Module Overview", "/template-demo/trinasolar-energy-v1/en/products/"],
    ["Vertex N Series", "/template-demo/trinasolar-energy-v1/en/vertex-n-series/"],
    ["Vertex S+ Series", "/template-demo/trinasolar-energy-v1/en/vertex-s-series/"],
    ["BIPV", "/template-demo/trinasolar-energy-v1/en/introduction-bipv/"],
    ["Utility", "/template-demo/trinasolar-energy-v1/en/trinasolar-utility-modules/"],
    ["Commercial & Industrial", "/template-demo/trinasolar-energy-v1/en/Trinasolar-Commercial-and-Industry-Modules/"],
    ["Residential", "/template-demo/trinasolar-energy-v1/en/Trinasolar-Residential-Modules/"],
  ]},
  { title: "TrinaTracker", href: "/template-demo/trinasolar-energy-v1/en/trinatracker/", children: [
    ["TrinaTracker Overview", "/template-demo/trinasolar-energy-v1/en/trinatracker/"],
    ["Vanguard-1P", "/template-demo/trinasolar-energy-v1/en/vanguard1p/"],
    ["Vanguard-2P", "/template-demo/trinasolar-energy-v1/en/vanguard2p/"],
    ["FixOrigin", "/template-demo/trinasolar-energy-v1/en/fixorigin/"],
    ["Smart Control System", "/template-demo/trinasolar-energy-v1/en/smart-control-system/"],
    ["TrinaBot", "/template-demo/trinasolar-energy-v1/en/bracket-smart-control/"],
  ]},
  { title: "Trina Storage", href: "/template-demo/trinasolar-energy-v1/en/trinastorage/", children: [
    ["Trina Storage Elementa Series", "/template-demo/trinasolar-energy-v1/en/elementa-series/"],
    ["Elementa 3", "/template-demo/trinasolar-energy-v1/en/elementa3/"],
    ["Elementa 2 Pro Platform", "/template-demo/trinasolar-energy-v1/en/elementa-2-pro-platform/"],
  ]},
  { title: "Sustainability", href: "/template-demo/trinasolar-energy-v1/en/development/", children: [
    ["Environmental", "/template-demo/trinasolar-energy-v1/en/esg/"],
    ["Social", "/template-demo/trinasolar-energy-v1/en/social/"],
    ["Governance", "/template-demo/trinasolar-energy-v1/en/governance/"],
    ["ESG News", "/template-demo/trinasolar-energy-v1/en/esg-news/"],
    ["Policies and Reports", "/template-demo/trinasolar-energy-v1/en/download/?v=Reports"],
  ]},
  { title: "Service & Support", href: "/template-demo/trinasolar-energy-v1/en/contact-us/", children: [
    ["Contact Us", "/template-demo/trinasolar-energy-v1/en/contact-us/"],
    ["Downloads", "/template-demo/trinasolar-energy-v1/en/download/"],
    ["Where to Buy", "/template-demo/trinasolar-energy-v1/en/where-to-buy/"],
    ["Customer Service Portal", "https://customerservice.trinasolar.com/"],
    ["Module Authenticity", "https://customerservice.trinasolar.com/#/login?redirect=%2Fwarrantyclaim%2Fmoduleclaim"],
    ["FAQ", "https://customerservice.trinasolar.com/#/knowledge/list?type=Module"],
    ["Trinahub", "https://hub.trinasolar.com/English/"],
  ]},
];

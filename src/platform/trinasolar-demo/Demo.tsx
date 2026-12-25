import { notFound, redirect } from "next/navigation";
import { articles, legacyPaths, pages } from "./content";
import { Home } from "./Home";
import { ArticlePage, Interior, SearchPage } from "./Pages";
import { Products } from "./Products";
import { Footer, Header } from "./Shell";
import "./demo.css";

type Props = {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
function route(slug?: string[]) {
  if (!slug?.length) return "/template-demo/trinasolar-energy-v1/en/";
  const rawPath = `/template-demo/trinasolar-energy-v1/en/${slug.join("/")}/`;
  if (rawPath in pages || rawPath in articles) return rawPath;
  const escaped = `/template-demo/trinasolar-energy-v1/en/${slug.map(encodeURIComponent).join("/")}/`;
  return escaped in pages || escaped in articles ? escaped : rawPath;
}

export default async function Site({ params, searchParams }: Props) {
  const path = route((await params).slug);
  const search = await searchParams;
  if (path === "/template-demo/trinasolar-energy-v1/en/privacy-policy/") redirect("/template-demo/trinasolar-energy-v1/en/private-policy/");
  if (path === "/template-demo/trinasolar-energy-v1/en/legal-contacts/") redirect("/template-demo/trinasolar-energy-v1/en/legal-statement/");
  const article = articles[path];
  const page = pages[path];
  const query = Array.isArray(search.q) ? search.q[0] : search.q;
  if (Object.hasOwn(legacyPaths, path)) redirect(legacyPaths[path]);
  if (!page && !article && path !== "/template-demo/trinasolar-energy-v1/en/search/") notFound();
  const isHome = path === "/template-demo/trinasolar-energy-v1/en/";
  return <div className="trina-demo"><div id="top" className={isHome ? "trina-site trina-home" : "trina-site trina-interior"}>
    <a className="skip-link" href="#content">Skip to content</a>
    <Header />
    <main id="content">
      {isHome ? <Home /> :
        path === "/template-demo/trinasolar-energy-v1/en/search/" ? <SearchPage query={query ?? ""} /> :
        article ? <ArticlePage article={article} /> :
        page.key === "products" ? <Products page={page} /> :
        <Interior page={page} reports={search.v === "Reports"} />}
    </main>
    <Footer />
  </div></div>;
}

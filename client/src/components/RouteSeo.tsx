import { useEffect } from "react";
import { getPageSeo, SEO_SITE_NAME } from "@shared/seo";

function setMeta(selector: string, attribute: "name" | "property", key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.content = content;
}

export function RouteSeo({ pathname }: { pathname: string }) {
  useEffect(() => {
    const metadata = getPageSeo(pathname);
    document.title = metadata.title;
    setMeta('meta[name="description"]', "name", "description", metadata.description);
    setMeta('meta[name="keywords"]', "name", "keywords", metadata.keywords);
    setMeta('meta[name="robots"]', "name", "robots", metadata.robots);
    setMeta('meta[property="og:site_name"]', "property", "og:site_name", SEO_SITE_NAME);
    setMeta('meta[property="og:title"]', "property", "og:title", metadata.title);
    setMeta('meta[property="og:description"]', "property", "og:description", metadata.description);
    setMeta('meta[name="twitter:title"]', "name", "twitter:title", metadata.title);
    setMeta('meta[name="twitter:description"]', "name", "twitter:description", metadata.description);
  }, [pathname]);
  return null;
}

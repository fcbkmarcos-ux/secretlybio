import express, { type Express } from "express";
import fs from "fs";
import { type Server } from "http";
import { nanoid } from "nanoid";
import path from "path";
import { createServer as createViteServer } from "vite";
import viteConfig from "../../vite.config";
import { registerPublicPresellRoute } from "../presell/publicRoute";
import { getPageSeo, renderSeoHead } from "./seo";

function findBuiltStylesheetHref(distPath: string): string {
  try {
    const html = fs.readFileSync(path.resolve(distPath, "index.html"), "utf-8");
    const links = html.match(/<link\b[^>]*>/gi) ?? [];
    for (const link of links) {
      if (!/\brel=["']stylesheet["']/i.test(link)) continue;
      const href = link.match(/\bhref=["']([^"']+)["']/i)?.[1];
      if (href?.startsWith("/")) return href;
    }
    const assetsPath = path.resolve(distPath, "assets");
    const css = fs.readdirSync(assetsPath).find(file => file.endsWith(".css"));
    if (css) return `/assets/${encodeURIComponent(css)}`;
  } catch (error) {
    console.error("Could not locate the built stylesheet for public presells:", error instanceof Error ? error.message : "unknown error");
  }
  return "/";
}

export async function setupVite(app: Express, server: Server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    // Keep the file-serving limits of vite.config.ts; only the options above differ here.
    server: { ...viteConfig.server, ...serverOptions },
    appType: "custom",
  });

  registerPublicPresellRoute(app, () => "/src/index.css");
  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;
    const pathname = new URL(url, "http://localhost").pathname;
    const pageSeo = getPageSeo(pathname);

    try {
      const clientTemplate = path.resolve(
        import.meta.dirname,
        "../..",
        "client",
        "index.html"
      );

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      const page = await vite.transformIndexHtml(url, renderSeoHead(template, pathname));
      res.status(pageSeo.status).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

export function serveStatic(app: Express) {
  // Em produção local/Docker, o bundle fica em dist/ e o público em
  // dist/public. Na Vercel, a função serverless roda com cwd na raiz do
  // projeto e o público também está em dist/public — tenta os dois.
  const candidates = [
    path.resolve(import.meta.dirname, "public"),
    path.resolve(process.cwd(), "dist", "public"),
    path.resolve(process.cwd(), "public"),
  ];
  const distPath =
    process.env.NODE_ENV === "development"
      ? path.resolve(import.meta.dirname, "../..", "dist", "public")
      : candidates.find(p => fs.existsSync(p)) ?? candidates[0];
  if (!fs.existsSync(distPath)) {
    console.error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }

  app.use(express.static(distPath, { index: false }));

  const stylesheetHref = findBuiltStylesheetHref(distPath);
  registerPublicPresellRoute(app, () => stylesheetHref);

  // Serve app pages with route-specific metadata in the initial HTML, not a client-side effect.
  app.get("*", async (req, res, next) => {
    try {
      const pathname = new URL(req.originalUrl, "http://localhost").pathname;
      const pageSeo = getPageSeo(pathname);
      const template = await fs.promises.readFile(path.resolve(distPath, "index.html"), "utf-8");
      const page = renderSeoHead(template, pathname);
      res.status(pageSeo.status).type("html").send(page);
    } catch (error) {
      next(error);
    }
  });
}

import "dotenv/config";
import express, { type Express } from "express";
import type { Server } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerLocalAuthRoutes } from "./localAuth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { registerStorageProxy } from "./storageProxy";
import { serveStatic, setupVite } from "./vite";
import { sameOriginGuard, securityHeaders } from "./security";

// Fábrica sem efeitos colaterais: monta o app Express e o devolve, sem
// dar listen(). É usada pelo servidor standalone (server/_core/index.ts)
// e pela função serverless da Vercel (api/index.ts), que importa o bundle
// dist/app.js. Não colocar listen() aqui — na Vercel isso travaria a função.
export async function createApp(server?: Server): Promise<Express> {
  const app = express();
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(sameOriginGuard);
  // Five-MB images encoded as Base64 fit within 8 MB; larger bodies are reserved for explicit backup import.
  // Rotas públicas pequenas (auth/lead/analytics) não precisam de corpo grande:
  // teto baixo corta DoS de parsing/scrypt com senha gigante.
  app.use((req, res, next) => {
    const small = /^\/api\/(auth|leads|analytics)\//.test(req.path);
    const limit = small ? "16kb" : req.path.includes("/api/trpc/presell.pages.import") ? "26mb" : "8mb";
    express.json({ limit })(req, res, next);
  });
  app.use(express.urlencoded({ limit: "16kb", extended: false }));
  // Erro de parsing/tamanho sem vazar stack nem detalhe interno.
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    const status = (err as { status?: number })?.status;
    if (status === 413) { res.status(413).json({ error: "Envio grande demais." }); return; }
    if (err instanceof SyntaxError) { res.status(400).json({ error: "Dados inválidos." }); return; }
    next(err);
  });
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  // Storage URLs are intentionally relative so the same records work in Preview and production.
  // Register this before tRPC/static serving so `/manus-storage/*` is never swallowed by a fallback.
  registerStorageProxy(app);
  registerLocalAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server as Server);
  } else {
    serveStatic(app);
  }
  return app;
}

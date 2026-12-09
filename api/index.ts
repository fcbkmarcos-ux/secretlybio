// Entrada serverless da Vercel: exporta o mesmo app Express do servidor
// standalone, sem dar listen(). O bundle dist/app.js é gerado pelo
// `pnpm build` (ver package.json) e não tem efeitos colaterais na importação.
// A instância é cacheada entre invocações para evitar remontar o app a cada request.
import type { Express } from "express";

let appPromise: Promise<Express> | null = null;

async function getApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = import("../dist/app.js").then(m => m.createApp());
  }
  return appPromise;
}

export default async function handler(req: any, res: any) {
  const app = await getApp();
  app(req, res);
}

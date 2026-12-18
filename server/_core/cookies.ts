import type { CookieOptions, Request } from "express";

export function getSessionCookieOptions(_req: Request): CookieOptions {
  // Painel é same-site: Lax bloqueia o cookie em POST cross-site (CSRF) sem
  // quebrar navegação normal. "none" era herança do frame de Preview do Manus.
  return { httpOnly: true, path: "/", sameSite: "lax", secure: true };
}

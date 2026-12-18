import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { presellRouter } from "./presell/router";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    // Nunca devolver a linha inteira do usuário: passwordHash/openId não
    // podem chegar ao navegador (nem ao localStorage via useAuth).
    me: publicProcedure.query(opts => {
      const u = opts.ctx.user;
      return u ? { id: u.id, name: u.name, email: u.email, role: u.role, loginMethod: u.loginMethod } : null;
    }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  presell: presellRouter,
});

export type AppRouter = typeof appRouter;

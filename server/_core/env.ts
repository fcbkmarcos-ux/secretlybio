// Valores de ambiente do Secret Ly — agora independente do Manus.
// Login local (email + senha) e storage local; não é preciso conta Manus.
export const ENV = {
  // Identificador fixo da aplicação (antes era MANUS_PROJECT_ID).
  get appId() { return "secretly"; },
  // Segredo HS256 das sessões JWT. Em produção é obrigatório: sem ele o
  // login falha com mensagem clara e nunca usa um segredo padrão fraco.
  get sessionSecret() { return process.env.SESSION_SECRET ?? ""; },
  // Compat: código legado lia MANUS_JWT_SECRET; agora SESSION_SECRET manda.
  get cookieSecret() { return process.env.SESSION_SECRET ?? process.env.MANUS_JWT_SECRET ?? ""; },
  get databaseUrl() { return process.env.DATABASE_URL ?? ""; },
  get ownerOpenId() { return process.env.OWNER_OPEN_ID ?? ""; },
  get isProduction() { return process.env.NODE_ENV === "production"; },
  // Admin inicial (só para criar o primeiro usuário; ver scripts/create-admin.ts).
  get adminEmail() { return process.env.ADMIN_EMAIL ?? ""; },
  get adminPassword() { return process.env.ADMIN_PASSWORD ?? ""; },
  // Mantidos apenas para os recursos inertes (LLM/imagem/voz/notificação),
  // que já falham com mensagem clara sem essas vars. O fluxo principal
  // (login, editor, upload, páginas públicas) não usa nenhum deles.
  get forgeApiUrl() { return process.env.MANUS_API_URL ?? ""; },
  get forgeApiKey() { return process.env.MANUS_API_KEY ?? ""; },
  // Sem PUBLIC_SITE_ORIGIN configurado não há origem pública: nenhum
  // domínio é inventado e nenhuma URL de Preview é usada. Chamadores devem
  // tratar "" como "só caminho relativo" (ver publicPageUrl em
  // server/presell/router.ts e configuredPublicOrigin em server/_core/seo.ts).
  // Deploy escolhido: Vercel, em https://secretly.vercel.app — configure
  // PUBLIC_SITE_ORIGIN com esse valor nas variáveis da Vercel (ver README).
  get publicSiteOrigin() { return process.env.PUBLIC_SITE_ORIGIN?.trim() ?? ""; },
  // Cloudinary (plano gratuito) — armazenamento das imagens do editor.
  // Opcional em dev (sem elas, o upload usa disco local); obrigatório na
  // Vercel, onde o disco é efêmero/só de leitura e o upload local falha.
  // Só leitura de process.env aqui — nenhum valor é inventado.
  get cloudinaryCloudName() { return process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? ""; },
  get cloudinaryApiKey() { return process.env.CLOUDINARY_API_KEY?.trim() ?? ""; },
  get cloudinaryApiSecret() { return process.env.CLOUDINARY_API_SECRET?.trim() ?? ""; },
};

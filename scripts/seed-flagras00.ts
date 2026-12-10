// Publica a presell /p/flagras00 direto no banco, sem depender do login.
//
// Por que existe: a página pública não precisa de login — ela só lê a
// linha publicada em `presell_pages`. Este script cria essa linha (e o
// usuário dono dela), então o link da bio funciona mesmo antes de o
// editor ser usado. Rodar de novo só atualiza o conteúdo, não duplica.
// (O login agora é local, email + senha — ver INDEPENDENT_AUTH.md.)
//
// Uso:
//   DATABASE_URL='mysql://...:4000/test?sslaccept=strict' pnpm seed:flagras00
//   SEED_DRY_RUN=1 pnpm tsx scripts/seed-flagras00.ts   (só valida, não grava)
//
// Conteúdo inicial montado a partir do perfil público @flagras00
// (nome, bio, foto e reels em destaque). Nada aqui é definitivo: quando o
// editor estiver funcionando, tudo pode ser trocado por lá.
//
// As imagens NÃO usam mais links do CDN do Instagram: em 09/12/2026 os
// links gerados de manhã já retornavam 403 (assinatura vencida) para a
// foto de perfil e 2 das 3 capas. Por isso as fotos foram baixadas e
// guardadas em `client/public/images/flagras00/` — o Vite as serve junto
// com o site na Vercel e elas não expiram. Os reels em destaque são os
// com capa legível e mais curtidas; o reel "Dia de treino" (o mais
// curtido, 66 curtidas) ficou de fora porque a capa dele vem toda
// preta — dá pra incluir depois com outra capa.
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { eq } from "drizzle-orm";
import { getDb, getUserByOpenId, upsertUser } from "../server/db";
import { hashPassword } from "../server/_core/password";
import { presellHistory, presellPages } from "../drizzle/schema";
import { createTemplateConfig, presellConfigSchema, type PresellConfig } from "../shared/presell";

const OWNER_OPEN_ID = "local:dex";
const SLUG = "flagras00";
const PAGE_NAME = "flagras00";
const PUBLIC_URL = `https://secretlybio.vercel.app/p/${SLUG}`;

const AVATAR_URL = "https://secretlybio.vercel.app/images/flagras00/avatar.jpg";

/** Reels em destaque do perfil, com as capas salvas no projeto. */
const HIGHLIGHTS = [
  {
    id: "seed-highlight-1",
    internalName: "Conversa estranha",
    title: "Conversa estranha",
    category: "Reels",
    description: "Essa conversa estranha 😄",
    imageUrl: "https://secretlybio.vercel.app/images/flagras00/reel-conversa.jpg",
    destination: "https://www.instagram.com/reel/Dd9vbubSjAi/",
  },
  {
    id: "seed-highlight-2",
    internalName: "Reel em destaque",
    title: "Reel em destaque",
    category: "Reels",
    description: "Um dos reels mais curtidos do perfil.",
    imageUrl: "https://secretlybio.vercel.app/images/flagras00/reel-destaque.jpg",
    destination: "https://www.instagram.com/reel/DesNKY_h2Dr/",
  },
  {
    id: "seed-highlight-3",
    internalName: "Bem baixo",
    title: "Bem baixo",
    category: "Reels",
    description: "Bem baixo 😉😋",
    imageUrl: "https://secretlybio.vercel.app/images/flagras00/reel-baixo.jpg",
    destination: "https://www.instagram.com/reel/Dgvfl5Hu2ng/",
  },
];

export function buildFlagras00Config(): PresellConfig {
  const config = createTemplateConfig("profile");
  config.profile.name = "flagras00";
  config.profile.handle = "@flagras00";
  config.profile.subtitle = "SP 🇧🇷 · 22 anos";
  config.profile.description = "Jovem adulta de São Paulo. Acompanhe os storys e os reels por aqui 👆";
  config.profile.status = "";
  config.profile.helper = "Me chama no Instagram 👆";
  config.profile.avatar.url = AVATAR_URL;
  config.profile.visibility.status = false;
  config.socials = [
    { id: "seed-instagram", network: "instagram", label: "Instagram", url: "https://instagram.com/flagras00", enabled: true, color: "#e8d8f2", size: 28 },
  ];
  config.buttons = [
    {
      id: "seed-cta",
      internalName: "Botão principal",
      title: "Ver meu Instagram",
      description: "Reels, fotos e storys",
      url: "https://instagram.com/flagras00",
      icon: "arrow",
      iconPosition: "right",
      enabled: true,
      visible: true,
      openInNewTab: true,
      inheritGlobalBackground: false,
      style: {
        backgroundType: "gradient",
        backgroundColor: "#6366F1",
        gradientStart: "#6366F1",
        gradientEnd: "#8B5CF6",
        textColor: "#FFFFFF",
        width: "full",
        height: 52,
        fontSize: 14,
        fontWeight: 700,
        borderRadius: 12,
        borderColor: "#27272A",
        borderWidth: 1,
        shadow: 16,
        glow: 12,
        animation: "none",
        marginTop: 0,
        marginBottom: 0,
      },
    },
  ];
  config.highlights = HIGHLIGHTS.map(item => ({
    ...item,
    label: "VER REEL",
    enabled: true,
    visible: true,
    imagePositionX: 50,
    imagePositionY: 50,
    imageZoom: 1,
    imageRotation: 0,
    imageFlipX: false,
    imageFlipY: false,
    imageFitMode: "fill" as const,
    customAspectRatio: 1.5,
    inheritGlobalBorderColor: false,
    width: 360,
    height: 240,
    aspectRatio: "3:2" as const,
    shape: "card" as const,
    borderColor: "#27272A",
    borderWidth: 1,
    borderRadius: 10,
    shadow: 16,
    overlayColor: "#100d16",
    overlayOpacity: 0.75,
    textAlignment: "left" as const,
    textPosition: "bottom" as const,
  }));
  // A rota pública valida a configuração ao ler (validateConfig): se isto
  // falhar, o script morre aqui em vez de publicar uma página que dá 503.
  return presellConfigSchema.parse(config);
}

async function main() {
  const config = buildFlagras00Config();
  console.log(`Configuração validada: ${config.buttons.length} botão, ${config.socials.length} rede social, ${config.highlights.length} destaques.`);

  if (process.env.SEED_DRY_RUN) {
    console.log("SEED_DRY_RUN: nada foi gravado no banco.");
    console.log(`Página que seria publicada: ${PUBLIC_URL}`);
    return;
  }

  const db = await getDb();
  if (!db) {
    console.error("DATABASE_URL não configurada ou banco indisponível.");
    process.exit(1);
  }

  await upsertUser({ openId: OWNER_OPEN_ID, name: "dex", loginMethod: "local-seed" });
  // Se ADMIN_PASSWORD estiver definida, o dono do seed também ganha senha
  // (hash scrypt) e pode entrar em /login com ADMIN_EMAIL. Sem ela, o seed
  // continua publicando a página sem depender de login — a senha nunca é
  // gravada em texto no banco.
  const adminPassword = process.env.ADMIN_PASSWORD ?? "";
  const adminEmail = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  if (adminPassword.length >= 8) {
    await upsertUser({
      openId: OWNER_OPEN_ID,
      email: adminEmail || "dex@secretly.local",
      passwordHash: await hashPassword(adminPassword),
      loginMethod: "local-seed",
    });
    console.log("Senha do dono definida a partir de ADMIN_PASSWORD (hash scrypt).");
  }
  const owner = await getUserByOpenId(OWNER_OPEN_ID);
  if (!owner) {
    console.error("Não foi possível criar ou localizar o usuário dono da página.");
    process.exit(1);
  }

  const now = new Date();
  const [existing] = await db.select().from(presellPages).where(eq(presellPages.slug, SLUG)).limit(1);
  if (existing) {
    await db
      .update(presellPages)
      .set({ name: PAGE_NAME, status: "published", draftConfig: config, publishedConfig: config, publishedAt: now, updatedAt: now })
      .where(eq(presellPages.id, existing.id));
    console.log(`Página /p/${SLUG} atualizada (já existia).`);
  } else {
    const id = randomUUID();
    await db.transaction(async tx => {
      await tx.insert(presellPages).values({
        id,
        ownerId: owner.id,
        name: PAGE_NAME,
        slug: SLUG,
        status: "published",
        draftConfig: config,
        publishedConfig: config,
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
      });
      await tx.insert(presellHistory).values({
        id: randomUUID(),
        pageId: id,
        userId: owner.id,
        changeType: "publish",
        configurationSnapshot: config,
        createdAt: now,
      });
    });
    console.log(`Página /p/${SLUG} criada e publicada.`);
  }
  console.log(`Link da bio: ${PUBLIC_URL}`);
}

// Só executa quando chamado direto (pnpm seed:flagras00). Importar o
// arquivo (ex.: para validar ou renderizar a config num teste) não toca
// no banco.
const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  await main();
  process.exit(0);
}

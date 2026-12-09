// Publica a presell /p/flagras00 direto no banco, sem depender do login.
//
// Por que existe: o login e o editor dependem das variáveis MANUS_*, que
// não estavam no zip do projeto. Sem elas, o editor não abre — mas a
// página pública não precisa de login: ela só lê a linha publicada em
// `presell_pages`. Este script cria essa linha (e o usuário dono dela),
// então o link da bio funciona hoje, e o editor pode ser resolvido depois
// sem pressa. Rodar de novo só atualiza o conteúdo, não duplica.
//
// Uso:
//   DATABASE_URL='mysql://...:4000/test?sslaccept=strict' pnpm seed:flagras00
//   SEED_DRY_RUN=1 pnpm tsx scripts/seed-flagras00.ts   (só valida, não grava)
//
// Conteúdo inicial montado a partir do perfil público @flagras00
// (nome, bio, foto e reels em destaque). Nada aqui é definitivo: quando o
// editor estiver funcionando, tudo pode ser trocado por lá. A foto e as
// capas dos reels usam as URLs atuais do CDN do Instagram, que podem
// expirar com o tempo — se alguma imagem sumir, basta trocar pela foto
// enviada no editor.
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { eq } from "drizzle-orm";
import { getDb, getUserByOpenId, upsertUser } from "../server/db";
import { presellHistory, presellPages } from "../drizzle/schema";
import { createTemplateConfig, presellConfigSchema, type PresellConfig } from "../shared/presell";

const OWNER_OPEN_ID = "local:dex";
const SLUG = "flagras00";
const PAGE_NAME = "flagras00";
const PUBLIC_URL = `https://secretly.vercel.app/p/${SLUG}`;

const AVATAR_URL =
  "https://scontent.cdninstagram.com/v/t51.82787-19/792863851_17895490815605392_670812296729768260_n.jpg?stp=dst-jpg_s150x150_tt6&_nc_cat=100&ig_cache_key=GGskQi_QOiWl2pM-AESxitE6NE8JbmNDAQAB1501500j-ccb7-5&ccb=7-5&_nc_sid=669407&efg=eyJ2ZW5jb2RlX3RhZyI6InByb2ZpbGVfcGljLnd3dy4xMDgwLkMzIn0%3D&_nc_ohc=_Up-TKZRp9QQ7kNvwGrCvOd&_nc_oc=AdpT5EgvLfH7_QSCsODNHhSFpNqNOuzf9ekklAaAzSFoJZLNp_bCxJSsO8huc0kZtCDF_Xsc7xs98RDFVcBj0eCk&_nc_zt=24&_nc_ht=scontent.cdninstagram.com&_nc_gid=f6AiBuZJmJFsU7JxQNO-yA&_nc_ct=FQQ1Ciw8FQIVAgAAAA&oh=00_AQVvG-d7dUke6j9AnNOmxLBXMepoh9uMCk2pt3YYeAZFBw&oe=6B1F2BEA";

/** Reels em destaque do perfil, com as capas atuais do CDN do Instagram. */
const HIGHLIGHTS = [
  {
    id: "seed-highlight-1",
    internalName: "Reel em destaque",
    title: "Reel em destaque",
    category: "Reels",
    description: "O reel mais curtido do perfil.",
    imageUrl:
      "https://scontent-dfw6-2.cdninstagram.com/v/t51.71878-15/842529464_1916488669330204_6499840082709349431_n.jpg?stp=dst-jpg_e35_tt6&_nc_cat=110&ccb=7-5&_nc_sid=18de74&efg=eyJlZmdfdGFnIjoiQ0xJUFMuYmVzdF9pbWFnZV91cmxnZW4uQzMifQ%3D%3D&_nc_ohc=BS3DDWi2kmgQ7kNvwHnJeXG&_nc_oc=AdrKgWZDSEiJlr6mmmRkcrxKoQ4Et-oR5QDlKIv2H8RJo_4uB-bKcXbuPtcyKe8OW0qqnlM5v2Wuwiq9FF4HqFfY&_nc_zt=23&_nc_ht=scontent-dfw6-2.cdninstagram.com&_nc_gid=f6AiBuZJmJFsU7JxQNO-yA&_nc_ct=FQQ1Ciw8FQoVBAAAAA&oh=00_AQUZqdAY6upBs4JQtQbIHjbc2slD4NiVzfkAnQAVoyyK9g&oe=6B1F0AF4",
    destination: "https://www.instagram.com/reel/DeS0YzAO-z_/",
  },
  {
    id: "seed-highlight-2",
    internalName: "Outro destaque",
    title: "Outro destaque",
    category: "Reels",
    description: "Um dos reels mais comentados do perfil.",
    imageUrl:
      "https://scontent-dfw5-2.cdninstagram.com/v/t51.71878-15/843397454_4677243352558274_2360548647377859876_n.jpg?stp=dst-jpg_e35_tt6&_nc_cat=102&ccb=7-5&_nc_sid=18de74&efg=eyJlZmdfdGFnIjoiQ0xJUFMuYmVzdF9pbWFnZV91cmxnZW4uQzMifQ%3D%3D&_nc_ohc=c7g8WzkFLw8Q7kNvwH2_5Hq&_nc_oc=AdoqxhFYSCLo_6I3AbJqI1BOX7Jo_qB_pqtOENSuh4NdHeXpRDsmUMNucMWRsbwBjJotoWLywjGiKHopyx-hA9Q3&_nc_zt=23&_nc_ht=scontent-dfw5-2.cdninstagram.com&_nc_gid=f6AiBuZJmJFsU7JxQNO-yA&_nc_ct=FQQ1Ciw8FQoVBAAAAA&oh=00_AQVlQa87LbS6mJvf8q61H_Ni7nbq6M4c7IXOuVOUpWv6sA&oe=6B1F03CF",
    destination: "https://www.instagram.com/reel/DefHHOoJe7G/",
  },
  {
    id: "seed-highlight-3",
    internalName: "Treino",
    title: "Treino",
    category: "Rotina",
    description: "Dia de treino.",
    imageUrl:
      "https://scontent-dfw6-1.cdninstagram.com/v/t51.71878-15/833462042_1023545344029520_5249613126363414156_n.jpg?stp=dst-jpg_e35_tt6&_nc_cat=101&ccb=7-5&_nc_sid=18de74&efg=eyJlZmdfdGFnIjoiQ0xJUFMuYmVzdF9pbWFnZV91cmxnZW4uQzMifQ%3D%3D&_nc_ohc=c7g8WzkFLw8Q7kNvwHnJeXG&_nc_oc=AdoqxhFYSCLo_6I3AbJqI1BOX7Jo_qB_pqtOENSuh4NdHeXpRDsmUMNucMWRsbwBjJotoWLywjGiKHopyx-hA9Q3&_nc_zt=23&_nc_ht=scontent-dfw6-1.cdninstagram.com&_nc_gid=f6AiBuZJmJFsU7JxQNO-yA&_nc_ct=FQQ1Ciw8FQoVBAAAAA&oh=00_AQVEV5G5Fg4SHdYeq8Z_H50XHF0-eem3qj9Wk6R_4rl-FQ&oe=6B1F2A37",
    destination: "https://www.instagram.com/reel/Dd98_yAxwyC/",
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

// Cria ou atualiza o usuário admin local (email + senha).
// Uso:
//   ADMIN_EMAIL='voce@exemplo.com' ADMIN_PASSWORD='senha-forte' pnpm create-admin
// A senha nunca é gravada em texto: só o hash scrypt vai ao banco.
// Rodar de novo com a mesma ADMIN_EMAIL só atualiza a senha/nome.
import { getDb, getUserByEmail, upsertUser } from "../server/db";
import { hashPassword } from "../server/_core/password";

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Defina ADMIN_EMAIL com um email válido.");
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("Defina ADMIN_PASSWORD com pelo menos 8 caracteres.");
    process.exit(1);
  }
  const db = await getDb();
  if (!db) {
    console.error("DATABASE_URL não configurada ou banco indisponível.");
    process.exit(1);
  }
  const passwordHash = await hashPassword(password);
  await upsertUser({
    openId: `email:${email}`,
    name: email.split("@")[0] || null,
    email,
    passwordHash,
    loginMethod: "local",
    role: "admin",
    lastSignedIn: new Date(),
  });
  const user = await getUserByEmail(email);
  if (!user) {
    console.error("Não foi possível criar ou localizar o admin.");
    process.exit(1);
  }
  console.log(`Admin pronto: ${email} (id ${user.id}). Entre em /login com esse email e senha.`);
}

await main();
process.exit(0);

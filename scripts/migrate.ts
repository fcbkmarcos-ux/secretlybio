// Roda as migrations usando o mesmo getDb() do app — que já trata o
// SSL do TiDB Cloud. Uso:
//   DATABASE_URL='mysql://...:4000/test?sslaccept=strict' pnpm tsx scripts/migrate.ts
// O drizzle-kit (`pnpm db:migrate`) usa a URL crua e não ativa o SSL do
// mysql2, então pode falhar no TiDB com erro de TLS. Este script é o
// caminho alternativo para o TiDB; para MySQL comum, os dois funcionam.
import { migrate } from "drizzle-orm/mysql2/migrator";
import { getDb } from "../server/db";

const db = await getDb();
if (!db) {
  console.error("DATABASE_URL não configurada ou banco indisponível.");
  process.exit(1);
}
await migrate(db, { migrationsFolder: "./drizzle" });
console.log("Migrations aplicadas com sucesso.");
process.exit(0);

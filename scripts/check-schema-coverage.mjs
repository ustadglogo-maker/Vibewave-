import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const sourceDir = path.join(root, "supabase/migrations");
const sourceFiles = fs.readdirSync(sourceDir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => path.join("supabase/migrations", name));
const cloudflareDir = path.join(root, "cloudflare/migrations");
const cloudflareFiles = fs.readdirSync(cloudflareDir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => path.join("cloudflare/migrations", name));

function readTables(files) {
  const tables = new Set();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(root, file), "utf8");
    const matches = sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?["'\x60]?([a-z_][a-z0-9_]*)/gi);
    for (const match of matches) tables.add(match[1].toLowerCase());
    const dropped = sql.matchAll(/DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?["'\x60]?([a-z_][a-z0-9_]*)/gi);
    for (const match of dropped) tables.delete(match[1].toLowerCase());
  }
  return tables;
}

if (!sourceFiles.length || !cloudflareFiles.length) {
  throw new Error("Both Supabase and Cloudflare migration directories must contain SQL files.");
}

const sourceTables = readTables(sourceFiles);
const cloudflareTables = readTables(cloudflareFiles);
const aliases = { stations: "radio_stations" };
const missing = [...sourceTables].filter((name) => !cloudflareTables.has(aliases[name] || name));
const mappedSourceNames = new Set([...sourceTables].map((name) => aliases[name] || name));
const cloudflareOnly = [...cloudflareTables].filter((name) => !mappedSourceNames.has(name)).sort();

console.log(\`Source migration files: \${sourceFiles.length}\`);
console.log(\`Cloudflare migration files: \${cloudflareFiles.length}\`);
console.log(\`Source tables across the full migration chain: \${sourceTables.size}\`);
console.log(\`Cloudflare migration tables: \${cloudflareTables.size}\`);
console.log(\`Table-name coverage: \${sourceTables.size - missing.length}/\${sourceTables.size}\`);
console.log("Source aliases:", JSON.stringify(aliases));
console.log("Cloudflare-only tables:", cloudflareOnly.join(", ") || "none");

if (missing.length) {
  console.error("Missing Cloudflare table equivalents:", missing.join(", "));
  process.exitCode = 1;
} else {
  console.log("PASS: every source table created in the migration chain has a Cloudflare table equivalent.");
}

console.log("NOTE: this checks table names only, not columns, indexes, constraints, triggers, RLS policies, RPCs, or behavior. See cloudflare/SCHEMA_GAP_REGISTER.md.");

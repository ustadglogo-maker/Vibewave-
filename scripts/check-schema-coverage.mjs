import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const sourceFiles = [
  "supabase/migrations/202612060001_initial_schema.sql",
  "supabase/migrations/202612060002_platform_control_center.sql",
];
const cloudflareDir = path.join(root, "cloudflare/migrations");
const cloudflareFiles = fs.readdirSync(cloudflareDir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => path.join("cloudflare/migrations", name));

function readTables(files) {
  const tables = new Set();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(root, file), "utf8");
    const matches = sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?["'`]?([a-z_][a-z0-9_]*)/gi);
    for (const match of matches) tables.add(match[1].toLowerCase());
    const dropped = sql.matchAll(/DROP\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?([a-z_][a-z0-9_]*)/gi);
    for (const match of dropped) tables.delete(match[1].toLowerCase());
  }
  return tables;
}

const sourceTables = readTables(sourceFiles);
const cloudflareTables = readTables(cloudflareFiles);
const aliases = { stations: "radio_stations" };
const missing = [...sourceTables].filter((name) => !cloudflareTables.has(aliases[name] || name));
const mappedSourceNames = new Set([...sourceTables].map((name) => aliases[name] || name));
const cloudflareOnly = [...cloudflareTables].filter((name) => !mappedSourceNames.has(name)).sort();

console.log(`Source tables: ${sourceTables.size}`);
console.log(`Cloudflare migration tables: ${cloudflareTables.size}`);
console.log(`Table-name coverage: ${sourceTables.size - missing.length}/${sourceTables.size}`);
console.log("Source aliases:", JSON.stringify(aliases));
console.log("Cloudflare-only tables:", cloudflareOnly.join(", ") || "none");

if (missing.length) {
  console.error("Missing Cloudflare table equivalents:", missing.join(", "));
  process.exitCode = 1;
} else {
  console.log("PASS: every source table has a Cloudflare table equivalent.");
}

console.log("NOTE: table-name coverage is not column/constraint/behavior parity. Review cloudflare/SCHEMA_GAP_REGISTER.md.");

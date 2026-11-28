// Loads .env from the project root into process.env (values never printed).
import fs from "node:fs";
const p = new URL("../.env", import.meta.url);
if (fs.existsSync(p)) for (const l of fs.readFileSync(p, "utf8").split("\n")) { const i = l.indexOf("="); if (i > 0 && !process.env[l.slice(0, i)]) process.env[l.slice(0, i)] = l.slice(i + 1).trim(); }

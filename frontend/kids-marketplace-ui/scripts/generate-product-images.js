#!/usr/bin/env node
/**
 * Generates one SVG image per catalogue product, all in the same flat style:
 * a pastel card per category, a simple icon per subcategory, and the product name.
 *
 *   node scripts/generate-product-images.js
 *
 * Reads the products from db/kids_marketplace_init.js (the MongoDB seed) and
 * writes src/assets/products/catalog/<id>.svg. Re-run it after adding products
 * to the seed. No dependencies, no network: the images are original artwork,
 * so there are no licence or trademark questions.
 */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const SEED = path.join(ROOT, "..", "..", "db", "kids_marketplace_init.js");
const OUT = path.join(ROOT, "src", "assets", "products", "catalog");

const INK = "#1f2a44";
const BACKGROUND = { books: "#fff3dc", toys: "#e6efff", clothes: "#f4e8ff" };
const ACCENTS = ["#ff8a5b", "#ffc145", "#5bc0be", "#6c8cff", "#f25f9a", "#7bd389", "#b388ff", "#4fb3e8"];

// ── Icons: drawn in a 160×160 box centred on (200,180) ────────────────────────
// Outline attributes; sw() lets an icon change the width or colour without repeating an attribute (invalid XML).
const sw = (width = 6, color = INK) =>
  `stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;
const s = sw();
const W = "#ffffff";

const ICONS = {
  "board-books": (a) => `
    <rect x="128" y="104" width="144" height="152" rx="16" fill="${a}" ${s}/>
    <rect x="128" y="104" width="26" height="152" rx="10" fill="${INK}" opacity="0.18"/>
    <circle cx="214" cy="168" r="30" fill="${W}" ${s}/>
    <path d="M178 228 h72" ${s} fill="none"/>`,
  "picture-books": (a) => `
    <path d="M200 132 Q160 112 114 122 V242 Q160 232 200 252 Z" fill="${W}" ${s}/>
    <path d="M200 132 Q240 112 286 122 V242 Q240 232 200 252 Z" fill="${W}" ${s}/>
    <path d="M124 222 Q146 186 168 206 Q180 196 192 214 V238 Q160 226 124 232 Z" fill="${a}"/>
    <circle cx="246" cy="170" r="18" fill="${a}"/>`,
  "early-readers": (a) => `
    <rect x="128" y="104" width="144" height="152" rx="12" fill="${a}" ${s}/>
    <path d="M200 140 l12 25 27 4 -20 19 5 27 -24 -13 -24 13 5 -27 -20 -19 27 -4 z" fill="${W}" ${s}/>`,
  "chapter-books": (a) => `
    <rect x="112" y="206" width="176" height="40" rx="8" fill="${a}" ${s}/>
    <rect x="126" y="160" width="156" height="40" rx="8" fill="${W}" ${s}/>
    <rect x="118" y="114" width="164" height="40" rx="8" fill="${a}" ${s} opacity="0.85"/>
    <path d="M146 134 h70 M150 180 h60 M140 226 h80" ${s} fill="none"/>`,
  "activity-books": (a) => `
    <rect x="118" y="110" width="128" height="146" rx="12" fill="${W}" ${s}/>
    <path d="M140 144 h84 M140 172 h84 M140 200 h56" ${s} fill="none" opacity="0.5"/>
    <path d="M226 252 l52 -92 22 12 -52 92 -26 14 z" fill="${a}" ${s}/>`,
  "non-fiction": (a) => `
    <rect x="114" y="108" width="128" height="146" rx="12" fill="${a}" ${s}/>
    <circle cx="232" cy="188" r="38" fill="${W}" fill-opacity="0.85" ${s}/>
    <path d="M260 216 l26 26" ${sw(12)} fill="none"/>`,
  "baby-toys": (a) => `
    <rect x="194" y="96" width="12" height="160" rx="6" fill="${INK}"/>
    <ellipse cx="200" cy="238" rx="74" ry="20" fill="${a}" ${s}/>
    <ellipse cx="200" cy="206" rx="60" ry="18" fill="${W}" ${s}/>
    <ellipse cx="200" cy="176" rx="46" ry="16" fill="${a}" ${s}/>
    <ellipse cx="200" cy="148" rx="32" ry="14" fill="${W}" ${s}/>
    <circle cx="200" cy="114" r="16" fill="${a}" ${s}/>`,
  building: (a) => `
    <rect x="118" y="184" width="76" height="72" rx="8" fill="${a}" ${s}/>
    <rect x="206" y="184" width="76" height="72" rx="8" fill="${W}" ${s}/>
    <rect x="162" y="108" width="76" height="72" rx="8" fill="${a}" ${s} opacity="0.8"/>`,
  puzzles: (a) => `
    <path d="M124 136 h40 a20 20 0 1 1 40 0 h40 v40 a20 20 0 1 1 0 40 v40 h-40 a20 20 0 1 0 -40 0 h-40 z" fill="${a}" ${s}/>`,
  "stem-kits": (a) => `
    <path d="M176 104 h48 M184 104 v52 l-60 92 a10 10 0 0 0 8 14 h136 a10 10 0 0 0 8 -14 l-60 -92 v-52" fill="${W}" ${s}/>
    <path d="M146 220 h108 l20 30 a6 6 0 0 1 -5 9 h-138 a6 6 0 0 1 -5 -9 z" fill="${a}"/>
    <circle cx="186" cy="236" r="6" fill="${W}"/><circle cx="214" cy="244" r="4" fill="${W}"/>`,
  "arts-crafts": (a) => `
    <path d="M200 106 C 128 106 104 164 116 204 C 126 238 168 236 176 216 C 184 198 210 206 210 228 C 210 252 240 262 262 244 C 300 212 286 106 200 106 Z" fill="${W}" ${s}/>
    <circle cx="160" cy="160" r="13" fill="${a}"/><circle cx="204" cy="142" r="13" fill="#ffc145"/>
    <circle cx="248" cy="160" r="13" fill="#5bc0be"/><circle cx="256" cy="204" r="13" fill="#f25f9a"/>`,
  "pretend-play": (a) => `
    <path d="M130 170 h140 v52 a34 34 0 0 1 -34 34 h-72 a34 34 0 0 1 -34 -34 z" fill="${a}" ${s}/>
    <path d="M122 170 h156" ${s} fill="none"/><path d="M270 186 h22 M108 186 h22" ${s} fill="none"/>
    <path d="M176 148 q-10 -16 0 -32 M200 148 q-10 -16 0 -32 M224 148 q-10 -16 0 -32" ${s} fill="none" opacity="0.6"/>`,
  outdoor: (a) => `
    <circle cx="200" cy="180" r="74" fill="${a}" ${s}/>
    <path d="M130 156 Q200 196 270 156 M136 214 Q200 172 264 214" ${s} fill="none"/>
    <path d="M200 106 V254" ${s} fill="none"/>`,
  plush: (a) => `
    <circle cx="146" cy="124" r="26" fill="${a}" ${s}/><circle cx="254" cy="124" r="26" fill="${a}" ${s}/>
    <circle cx="200" cy="182" r="72" fill="${a}" ${s}/>
    <ellipse cx="200" cy="206" rx="30" ry="22" fill="${W}" ${s}/>
    <circle cx="174" cy="168" r="8" fill="${INK}"/><circle cx="226" cy="168" r="8" fill="${INK}"/>
    <circle cx="200" cy="198" r="7" fill="${INK}"/>`,
  vehicles: (a) => `
    <path d="M110 214 v-30 a12 12 0 0 1 12 -12 h22 l26 -36 h64 l30 36 h22 a12 12 0 0 1 12 12 v30 z" fill="${a}" ${s}/>
    <path d="M178 146 h48 l20 26 h-84 z" fill="${W}" ${s}/>
    <circle cx="150" cy="222" r="22" fill="${W}" ${s}/><circle cx="250" cy="222" r="22" fill="${W}" ${s}/>`,
  games: (a) => `
    <rect x="124" y="104" width="152" height="152" rx="28" fill="${a}" ${s}/>
    <circle cx="164" cy="144" r="12" fill="${W}"/><circle cx="236" cy="144" r="12" fill="${W}"/>
    <circle cx="200" cy="180" r="12" fill="${W}"/><circle cx="164" cy="216" r="12" fill="${W}"/>
    <circle cx="236" cy="216" r="12" fill="${W}"/>`,
  music: (a) => `
    <path d="M166 230 V126 l90 -18 v104" ${s} fill="none"/>
    <path d="M166 126 l90 -18 v26 l-90 18 z" fill="${INK}"/>
    <ellipse cx="146" cy="232" rx="24" ry="18" fill="${a}" ${s}/>
    <ellipse cx="236" cy="214" rx="24" ry="18" fill="${a}" ${s}/>`,
  babywear: (a) => `
    <path d="M164 108 h72 l40 34 -22 26 -14 -12 v58 q0 26 -26 34 h-28 q-26 -8 -26 -34 v-58 l-14 12 -22 -26 z" fill="${a}" ${s}/>
    <path d="M182 108 q18 22 36 0" ${s} fill="none"/>
    <circle cx="186" cy="236" r="4" fill="${INK}"/><circle cx="214" cy="236" r="4" fill="${INK}"/>`,
  tops: (a) => `
    <path d="M160 108 l-50 28 18 40 24 -12 v96 h96 v-96 l24 12 18 -40 -50 -28 q-18 22 -40 0 z" fill="${a}" ${s}/>
    <path d="M160 108 q40 30 80 0" ${s} fill="none"/>`,
  bottoms: (a) => `
    <path d="M140 106 h120 l14 152 h-50 l-24 -100 -24 100 h-50 z" fill="${a}" ${s}/>
    <path d="M140 124 h120" ${s} fill="none"/>`,
  dresses: (a) => `
    <path d="M176 104 h48 l6 46 q2 14 12 22 l48 84 h-180 l48 -84 q10 -8 12 -22 z" fill="${a}" ${s}/>
    <path d="M172 172 h56" ${s} fill="none"/>
    <circle cx="160" cy="232" r="6" fill="${W}"/><circle cx="200" cy="222" r="6" fill="${W}"/><circle cx="240" cy="232" r="6" fill="${W}"/>`,
  sleepwear: (a) => `
    <path d="M226 104 a78 78 0 1 0 50 132 a64 64 0 1 1 -50 -132 z" fill="${a}" ${s}/>
    <path d="M252 132 l6 12 13 2 -10 9 3 13 -12 -6 -12 6 3 -13 -10 -9 13 -2 z" fill="#ffc145" ${sw(4)}/>`,
  outerwear: (a) => `
    <path d="M160 108 l-48 30 -6 110 32 4 10 -84 v92 h104 v-92 l10 84 32 -4 -6 -110 -48 -30 q-20 18 -40 0 z" fill="${a}" ${s}/>
    <path d="M200 124 V260" ${s} fill="none"/><path d="M160 108 l40 22 40 -22" ${s} fill="none"/>`,
  footwear: (a) => `
    <path d="M128 132 h56 v54 q40 4 76 26 q20 12 20 30 v6 h-152 z" fill="${a}" ${s}/>
    <path d="M128 236 h152" ${s} fill="none"/>
    <path d="M184 160 h-20 M184 180 h-20" ${s} fill="none"/>`,
  accessories: (a) => `
    <path d="M118 206 q82 -40 164 0 q-82 28 -164 0 z" fill="${a}" ${s}/>
    <path d="M150 196 q4 -76 50 -76 q46 0 50 76" fill="${a}" ${s}/>
    <path d="M152 184 q48 -14 96 0" ${sw(6, W)} fill="none"/>`,
  school: (a) => `
    <path d="M176 120 a24 24 0 0 1 48 0" ${s} fill="none"/>
    <rect x="132" y="120" width="136" height="138" rx="30" fill="${a}" ${s}/>
    <rect x="156" y="190" width="88" height="48" rx="12" fill="${W}" ${s}/>
    <path d="M156 160 h88" ${s} fill="none"/>`,
};

function hash(str) {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

function escapeXml(t) {
  return t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
}

/** Split a product name into at most 3 lines of about 18 characters. */
function wrap(name, max = 18, maxLines = 3) {
  const words = name.replace(/\s+—\s+/g, " — ").split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > max && line) {
      lines.push(line);
      line = w;
    } else {
      line = (line + " " + w).trim();
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "") + "…";
  }
  return lines;
}

function svgFor(p) {
  const accent = ACCENTS[hash(p._id) % ACCENTS.length];
  const icon = (ICONS[p.subcategory] || ICONS.games)(accent);
  const lines = wrap(p.name);
  const lineHeight = 30;
  const firstY = 334 + (3 - lines.length) * (lineHeight / 2);
  const text = lines
    .map((l, i) => `<tspan x="200" y="${firstY + i * lineHeight}">${escapeXml(l)}</tspan>`)
    .join("");
  const label = p.subcategory.replace(/-/g, " ").toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 448" role="img" aria-label="${escapeXml(p.name)}">
  <rect width="400" height="448" fill="${BACKGROUND[p.category] || "#eef2f7"}"/>
  <circle cx="200" cy="180" r="112" fill="${accent}" opacity="0.18"/>
  <circle cx="70" cy="60" r="10" fill="${accent}" opacity="0.35"/><circle cx="338" cy="92" r="6" fill="${accent}" opacity="0.35"/>
  <g>${icon}
  </g>
  <text x="200" y="300" text-anchor="middle" font-family="'Segoe UI', 'Helvetica Neue', Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="2" fill="${INK}" opacity="0.55">${escapeXml(label)}</text>
  <text text-anchor="middle" font-family="'Segoe UI', 'Helvetica Neue', Arial, sans-serif" font-size="25" font-weight="800" fill="${INK}">${text}</text>
</svg>
`;
}

function loadSeedProducts() {
  const products = [];
  const collection = (rows) => ({
    createIndex() {},
    replaceOne(_f, doc) {
      rows.push(doc);
    },
    deleteMany() {},
    countDocuments() {
      return rows.length;
    },
  });
  const db = { products: collection(products), donations: collection([]) };
  vm.runInNewContext(fs.readFileSync(SEED, "utf8"), { db, print() {} });
  return products;
}

function main() {
  const products = loadSeedProducts();
  fs.mkdirSync(OUT, { recursive: true });
  const missingIcons = new Set();
  for (const p of products) {
    if (!ICONS[p.subcategory]) missingIcons.add(p.subcategory);
    fs.writeFileSync(path.join(OUT, `${p._id}.svg`), svgFor(p));
  }
  console.log(`Wrote ${products.length} images to ${path.relative(process.cwd(), OUT) || OUT}`);
  if (missingIcons.size) console.warn(`No icon for: ${[...missingIcons].join(", ")} (used the default)`);
}

if (require.main === module) main();

module.exports = { svgFor, wrap };

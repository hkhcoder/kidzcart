// Checks the MongoDB seed (db/kids_marketplace_init.js) without MongoDB:
// the seed is a mongosh script, so it runs here against a small fake `db`.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const REPO = path.join(__dirname, "..", "..", "..");
const SEED = path.join(REPO, "db", "kids_marketplace_init.js");
const ASSETS = path.join(REPO, "frontend", "kids-marketplace-ui", "src");

// The service can be tested on its own (e.g. inside its Docker build context),
// where the rest of the repo is not present.
const skip = fs.existsSync(SEED) ? false : "db/ seed not available outside the full repo";

function runSeed() {
  const products = [];
  const deleted = [];
  const fakeCollection = (rows, removed) => ({
    createIndex() {},
    replaceOne(_filter, doc) {
      rows.push(doc);
    },
    deleteMany(query) {
      removed.push(query);
    },
    countDocuments() {
      return rows.length;
    },
  });
  const db = { products: fakeCollection(products, deleted), donations: fakeCollection([], []) };
  vm.runInNewContext(fs.readFileSync(SEED, "utf8"), { db, print() {} });
  return { products, deleted };
}

// Real brands, titles and characters must never appear in the course catalogue.
const BANNED = [
  /lego/i,
  /seuss/i,
  /cat in the hat/i,
  /caterpillar/i,
  /goodnight moon/i,
  /water wow/i,
  /disney/i,
  /marvel/i,
  /barbie/i,
  /hot wheels/i,
  /peppa/i,
  /paw patrol/i,
  /pok[eé]mon/i,
];

test("the seed has 300 products: 100 books, 100 toys and 100 clothes, all with unique ids", { skip }, () => {
  const { products } = runSeed();
  assert.equal(products.length, 300);
  for (const cat of ["books", "toys", "clothes"]) {
    assert.equal(products.filter((p) => p.category === cat).length, 100, cat);
  }
  assert.equal(new Set(products.map((p) => p._id)).size, 300);
});

test("every product has valid prices, ages, tags, stock and rating", { skip }, () => {
  for (const p of runSeed().products) {
    const where = `${p._id} ${p.name}`;
    assert.ok(p.name && p.description && p.subcategory, where);
    assert.ok(p.price >= 99 && p.price <= 4999, `${where}: price ${p.price}`);
    assert.ok(Number.isInteger(p.ageMin) && Number.isInteger(p.ageMax), where);
    assert.ok(p.ageMin >= 0 && p.ageMin <= p.ageMax && p.ageMax <= 12, `${where}: ages`);
    assert.ok(Array.isArray(p.tags) && p.tags.length > 0, `${where}: tags`);
    assert.ok(p.tags.every((t) => t === t.toLowerCase()), `${where}: tags lower-case`);
    assert.ok(Number.isInteger(p.stock) && p.stock >= 0, `${where}: stock`);
    assert.ok(p.rating >= 0 && p.rating <= 5, `${where}: rating`);
  }
});

test("no product uses a real brand, title or character name", { skip }, () => {
  for (const p of runSeed().products) {
    for (const rx of BANNED) {
      assert.ok(!rx.test(p.name) && !rx.test(p.description), `${p._id} matches ${rx}`);
    }
  }
});

test("every product image exists in the Angular assets folder", { skip }, () => {
  for (const p of runSeed().products) {
    assert.ok(fs.existsSync(path.join(ASSETS, p.image)), `${p._id}: missing ${p.image}`);
  }
});

test("every product photo has a credit with an author, a free licence and a source", { skip }, () => {
  const credits = JSON.parse(
    fs.readFileSync(path.join(ASSETS, "assets", "products", "catalog", "credits.json"), "utf8"),
  );
  for (const p of runSeed().products) {
    const c = credits[p._id];
    assert.ok(c, `${p._id}: no credit`);
    assert.ok(c.author && c.source.startsWith("https://commons.wikimedia.org/"), `${p._id}: credit`);
    assert.match(c.license, /^(CC0|Public domain|PD|CC BY)/i, `${p._id}: licence ${c.license}`);
  }
});

test("re-running the seed removes the old demo catalogue ids", { skip }, () => {
  const { deleted } = runSeed();
  const ids = deleted[0]._id.$in;
  assert.ok(ids.includes("p1") && ids.includes("p-a") && ids.includes("p-z"));
});

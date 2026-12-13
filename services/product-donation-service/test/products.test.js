const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { stubModule, startApp, fake } = require("./helpers");

const books = [
  { id: "bk-009", name: "The Lantern Fox", category: "books", price: 299, ageMin: 3, ageMax: 6 },
];

const store = stubModule("store/mongo.js", ["listProducts", "getProduct", "createProduct"]);
const cache = stubModule("cache/redis.js", [
  "listKey",
  "idKey",
  "isEnabled",
  "getJson",
  "setJson",
  "invalidateListsForCategory",
]);
// The real key builder: the route must pass every filter into it.
const { listKey, idKey } = (() => {
  const path = require.resolve("../src/cache/redis.js");
  const saved = require.cache[path];
  delete require.cache[path];
  const real = require("../src/cache/redis.js");
  require.cache[path] = saved;
  return real;
})();

const { productsRouter } = require("../src/routes/products");

let app;
beforeEach(async () => {
  if (app) await app.close();
  Object.assign(store, {
    listProducts: fake(async () => ({ items: books, total: books.length })),
    getProduct: fake(async (id) => (id === "bk-009" ? books[0] : null)),
    createProduct: fake(async (input) => ({ id: "new1", ...input })),
  });
  Object.assign(cache, {
    listKey,
    idKey,
    isEnabled: () => true,
    getJson: fake(async () => null),
    setJson: fake(),
    invalidateListsForCategory: fake(),
  });
  app = await startApp((a) => a.use("/products", express.json(), productsRouter));
});
after(() => app && app.close());

test("GET /products on a cache miss reads MongoDB, returns an array and fills the cache", async () => {
  const res = await fetch(`${app.url}/products?category=books`);

  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-cache"), "MISS");
  assert.equal(res.headers.get("x-total-count"), "1");
  assert.deepEqual(await res.json(), books);
  assert.deepEqual(store.listProducts.calls[0][0], { category: "books" });
  assert.equal(cache.setJson.calls.length, 1);
  assert.equal(cache.setJson.calls[0][0], "km:products:list:books:q:");
  assert.deepEqual(cache.setJson.calls[0][1], { items: books, total: 1 });
});

test("GET /products passes every filter to MongoDB and into the cache key", async () => {
  const res = await fetch(
    `${app.url}/products?category=toys&age=5&maxPrice=1000&tags=Science,art&inStock=true&sort=rating&page=2&limit=10`,
  );

  assert.equal(res.status, 200);
  assert.deepEqual(store.listProducts.calls[0][0], {
    category: "toys",
    age: 5,
    maxPrice: 1000,
    tags: ["art", "science"],
    inStock: true,
    sort: "rating",
    page: 2,
    limit: 10,
  });
  assert.equal(
    cache.setJson.calls[0][0],
    "km:products:list:toys:q:|age=5|maxPrice=1000|tags=art,science|inStock=true|sort=rating|page=2|limit=10",
  );
});

test("GET /products rejects invalid filters with 400 and does not query MongoDB", async () => {
  for (const qs of ["age=abc", "age=40", "minPrice=500&maxPrice=100", "sort=random", "limit=1000"]) {
    const res = await fetch(`${app.url}/products?${qs}`);
    assert.equal(res.status, 400, qs);
    assert.ok((await res.json()).message, qs);
  }
  assert.equal(store.listProducts.calls.length, 0);
});

test("GET /products on a cache hit does not touch MongoDB", async () => {
  cache.getJson = fake(async () => ({ items: books, total: 7 }));

  const res = await fetch(`${app.url}/products?category=books`);

  assert.equal(res.headers.get("x-cache"), "HIT");
  assert.equal(res.headers.get("x-total-count"), "7");
  assert.deepEqual(await res.json(), books);
  assert.equal(store.listProducts.calls.length, 0);
});

test("GET /products ignores an old-format cached list (plain array) and reads MongoDB", async () => {
  cache.getJson = fake(async () => books);

  const res = await fetch(`${app.url}/products?category=books`);

  assert.equal(res.headers.get("x-cache"), "MISS");
  assert.equal(store.listProducts.calls.length, 1);
});

test("GET /products bypasses the cache when Redis is disabled", async () => {
  cache.isEnabled = () => false;

  const res = await fetch(`${app.url}/products`);

  assert.equal(res.headers.get("x-cache"), "BYPASS");
  assert.equal(cache.getJson.calls.length, 0);
  assert.equal(cache.setJson.calls.length, 0);
});

test("GET /products/:id returns the product, or 404 when it does not exist", async () => {
  const found = await fetch(`${app.url}/products/bk-009`);
  assert.equal(found.status, 200);
  assert.equal((await found.json()).name, "The Lantern Fox");

  const missing = await fetch(`${app.url}/products/nope`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { message: "Product not found" });
});

test("POST /products creates the product and clears the cached lists", async () => {
  const res = await fetch(`${app.url}/products`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Magnetic Tiles", category: "toys", price: 999 }),
  });

  assert.equal(res.status, 201);
  assert.equal((await res.json()).id, "new1");
  assert.deepEqual(
    cache.invalidateListsForCategory.calls.map((c) => c[0]),
    ["toys", "all"],
  );
});

test("POST /products returns the store's 4xx validation error to the client", async () => {
  store.createProduct = fake(async () => {
    const e = new Error("name, category, and a non-negative price are required");
    e.statusCode = 400;
    throw e;
  });

  const res = await fetch(`${app.url}/products`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });

  assert.equal(res.status, 400);
  assert.match((await res.json()).message, /required/);
  assert.equal(cache.invalidateListsForCategory.calls.length, 0);
});

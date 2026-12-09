const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { stubModule, startApp, fake } = require("./helpers");

const books = [{ id: "b1", name: "Cat in the Hat", category: "books", price: 499 }];

const store = stubModule("store/mongo.js", ["listProducts", "getProduct", "createProduct"]);
const cache = stubModule("cache/redis.js", [
  "listKey",
  "idKey",
  "isEnabled",
  "getJson",
  "setJson",
  "invalidateListsForCategory",
]);
const realRedis = { listKey: (c, q) => `list:${c ?? "all"}:${q ?? ""}`, idKey: (id) => `id:${id}` };

const { productsRouter } = require("../src/routes/products");

let app;
beforeEach(async () => {
  if (app) await app.close();
  Object.assign(store, {
    listProducts: fake(async () => books),
    getProduct: fake(async (id) => (id === "b1" ? books[0] : null)),
    createProduct: fake(async (input) => ({ id: "new1", ...input })),
  });
  Object.assign(cache, realRedis, {
    isEnabled: () => true,
    getJson: fake(async () => null),
    setJson: fake(),
    invalidateListsForCategory: fake(),
  });
  app = await startApp((a) => a.use("/products", express.json(), productsRouter));
});
after(() => app && app.close());

test("GET /products on a cache miss reads MongoDB and fills the cache", async () => {
  const res = await fetch(`${app.url}/products?category=books`);

  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-cache"), "MISS");
  assert.deepEqual(await res.json(), books);
  assert.deepEqual(store.listProducts.calls[0][0], { category: "books", q: undefined });
  assert.equal(cache.setJson.calls.length, 1);
  assert.equal(cache.setJson.calls[0][0], "list:books:");
});

test("GET /products on a cache hit does not touch MongoDB", async () => {
  cache.getJson = fake(async () => books);

  const res = await fetch(`${app.url}/products?category=books`);

  assert.equal(res.headers.get("x-cache"), "HIT");
  assert.deepEqual(await res.json(), books);
  assert.equal(store.listProducts.calls.length, 0);
});

test("GET /products bypasses the cache when Redis is disabled", async () => {
  cache.isEnabled = () => false;

  const res = await fetch(`${app.url}/products`);

  assert.equal(res.headers.get("x-cache"), "BYPASS");
  assert.equal(cache.getJson.calls.length, 0);
  assert.equal(cache.setJson.calls.length, 0);
});

test("GET /products/:id returns the product, or 404 when it does not exist", async () => {
  const found = await fetch(`${app.url}/products/b1`);
  assert.equal(found.status, 200);
  assert.equal((await found.json()).name, "Cat in the Hat");

  const missing = await fetch(`${app.url}/products/nope`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { message: "Product not found" });
});

test("POST /products creates the product and clears the cached lists", async () => {
  const res = await fetch(`${app.url}/products`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Lego", category: "toys", price: 999 }),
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

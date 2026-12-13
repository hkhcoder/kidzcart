const { test } = require("node:test");
const assert = require("node:assert/strict");

delete process.env.REDIS_URL;
const redis = require("../src/cache/redis");

test("list cache keys are lower-cased and include the trimmed search text", () => {
  assert.equal(redis.listKey("Books", "  Owl "), "km:products:list:books:q:owl");
  assert.equal(redis.listKey(undefined, undefined), "km:products:list:all:q:");
  assert.equal(redis.listKey("toys", "   "), "km:products:list:toys:q:");
});

test("every filter is part of the list key, in a fixed order", () => {
  const a = redis.listKey("toys", "", { sort: "rating", age: 5, tags: ["art", "science"] });
  const b = redis.listKey("toys", "", { tags: ["art", "science"], age: 5, sort: "rating" });
  assert.equal(a, "km:products:list:toys:q:|age=5|tags=art,science|sort=rating");
  assert.equal(a, b);
  // Different filters must never share a cached answer.
  assert.notEqual(redis.listKey("toys", "", { age: 5 }), redis.listKey("toys", "", { age: 6 }));
  assert.notEqual(redis.listKey("toys", "", { page: 1, limit: 10 }), redis.listKey("toys", "", { page: 2, limit: 10 }));
});

test("filtered keys still start with the category, so category invalidation clears them", () => {
  const key = redis.listKey("books", "fox", { maxPrice: 300 });
  assert.ok(key.startsWith("km:products:list:books:"));
});

test("product cache keys use the product id", () => {
  assert.equal(redis.idKey("bk-001"), "km:products:id:bk-001");
});

test("without REDIS_URL caching is disabled and calls are harmless no-ops", async () => {
  assert.equal(await redis.initRedis(), null);
  assert.equal(redis.isEnabled(), false);
  assert.equal(await redis.getJson("any"), null);
  await redis.setJson("any", { a: 1 }, 60);
  await redis.invalidateListsForCategory("books");
  assert.deepEqual(await redis.ping(), { ok: false, status: "disabled" });
});

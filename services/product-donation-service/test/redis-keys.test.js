const { test } = require("node:test");
const assert = require("node:assert/strict");

delete process.env.REDIS_URL;
const redis = require("../src/cache/redis");

test("list cache keys are lower-cased and include the trimmed search text", () => {
  assert.equal(redis.listKey("Books", "  cat "), "km:products:list:books:q:cat");
  assert.equal(redis.listKey(undefined, undefined), "km:products:list:all:q:");
  assert.equal(redis.listKey("toys", "   "), "km:products:list:toys:q:");
});

test("product cache keys use the product id", () => {
  assert.equal(redis.idKey("b1"), "km:products:id:b1");
});

test("without REDIS_URL caching is disabled and calls are harmless no-ops", async () => {
  assert.equal(await redis.initRedis(), null);
  assert.equal(redis.isEnabled(), false);
  assert.equal(await redis.getJson("any"), null);
  await redis.setJson("any", { a: 1 }, 60);
  assert.deepEqual(await redis.ping(), { ok: false, status: "disabled" });
});

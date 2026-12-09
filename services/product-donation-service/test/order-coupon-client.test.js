const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");

process.env.MARKETPLACE_SERVICE_URL = "http://marketplace.test:4001";
const { generateCoupon } = require("../src/clients/orderCouponClient");

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

test("generateCoupon POSTs to the marketplace service and returns the coupon", async () => {
  let seen;
  global.fetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ code: "DONATE-1", discount: 10 }), { status: 200 });
  };

  const coupon = await generateCoupon({ userId: "u1", discount: 10 });

  assert.deepEqual(coupon, { code: "DONATE-1", discount: 10 });
  assert.equal(seen.url, "http://marketplace.test:4001/coupon/generate");
  assert.equal(seen.init.method, "POST");
  assert.deepEqual(JSON.parse(seen.init.body), { userId: "u1", discount: 10 });
});

test("generateCoupon throws with the upstream status when the marketplace returns an error", async () => {
  global.fetch = async () => new Response("db down", { status: 503 });

  await assert.rejects(generateCoupon({ userId: "u1", discount: 10 }), (err) => {
    assert.equal(err.status, 503);
    assert.match(err.message, /503.*db down/);
    return true;
  });
});

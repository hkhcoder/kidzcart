const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createProduct } = require("../src/store/mongo");

// These inputs are rejected before any database call, so no MongoDB is needed.
test("createProduct rejects missing name, category or an invalid price with a 400", async () => {
  const bad = [
    {},
    { name: "Lego", category: "toys" },
    { name: "Lego", category: "toys", price: -1 },
    { name: "Lego", category: "toys", price: "abc" },
    { name: "   ", category: "toys", price: 5 },
    { name: "Lego", category: "", price: 5 },
  ];
  for (const input of bad) {
    await assert.rejects(createProduct(input), (err) => {
      assert.equal(err.statusCode, 400, JSON.stringify(input));
      return true;
    });
  }
});

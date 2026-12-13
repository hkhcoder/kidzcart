const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createProduct } = require("../src/store/mongo");

async function expect400(input, message) {
  await assert.rejects(createProduct(input), (err) => {
    assert.equal(err.statusCode, 400, JSON.stringify(input));
    if (message) assert.match(err.message, message);
    return true;
  });
}

// These inputs are rejected before any database call, so no MongoDB is needed.
test("createProduct rejects missing name, category or an invalid price with a 400", async () => {
  const bad = [
    {},
    { name: "Robot", category: "toys" },
    { name: "Robot", category: "toys", price: -1 },
    { name: "Robot", category: "toys", price: "abc" },
    { name: "   ", category: "toys", price: 5 },
    { name: "Robot", category: "", price: 5 },
  ];
  for (const input of bad) {
    await expect400(input);
  }
});

test("createProduct rejects invalid optional catalogue fields with a 400", async () => {
  const base = { name: "Robot", category: "toys", price: 999 };
  await expect400({ ...base, ageMin: 2.5 }, /ageMin/);
  await expect400({ ...base, ageMax: 30 }, /ageMax/);
  await expect400({ ...base, ageMin: 9, ageMax: 3 }, /ageMin must not be greater/);
  await expect400({ ...base, stock: -4 }, /stock/);
  await expect400({ ...base, rating: 7 }, /rating/);
  await expect400({ ...base, tags: "science" }, /tags/);
  await expect400({ ...base, tags: ["science", 3] }, /tags/);
});

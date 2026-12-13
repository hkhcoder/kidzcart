const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseListQuery } = require("../src/routes/productQuery");
const { buildProductFilter, buildProductSort } = require("../src/store/mongo");

test("an empty query means no filters (whole catalogue, sorted by name)", () => {
  assert.deepEqual(parseListQuery({}), { filters: {} });
  assert.deepEqual(parseListQuery({ category: "all", sort: "name" }), { filters: {} });
});

test("filters are trimmed, lower-cased and converted to numbers", () => {
  const { filters } = parseListQuery({
    category: " Books ",
    q: " owl ",
    age: "4",
    minPrice: "100",
    maxPrice: "500",
    tags: "Bedtime, animals,,bedtime",
    inStock: "true",
    sort: "PRICE-ASC",
  });
  assert.deepEqual(filters, {
    category: "books",
    q: "owl",
    age: 4,
    minPrice: 100,
    maxPrice: 500,
    tags: ["animals", "bedtime"],
    inStock: true,
    sort: "price-asc",
  });
});

test("page and limit default each other so paging is always complete", () => {
  assert.deepEqual(parseListQuery({ page: "3" }).filters, { page: 3, limit: 24 });
  assert.deepEqual(parseListQuery({ limit: "10" }).filters, { page: 1, limit: 10 });
});

test("bad values are reported as a message for a 400 response", () => {
  const cases = {
    "age must be a whole number": { age: "five" },
    "age must be between 0 and 18": { age: "19" },
    "ageMin must not be greater than ageMax": { ageMin: "9", ageMax: "3" },
    "minPrice must not be greater than maxPrice": { minPrice: "900", maxPrice: "100" },
    "limit must be between 1 and 100": { limit: "500" },
    "sort must be one of": { sort: "cheapest" },
  };
  for (const [expected, query] of Object.entries(cases)) {
    const { error } = parseListQuery(query);
    assert.ok(error && error.startsWith(expected), `${JSON.stringify(query)} → ${error}`);
  }
});

test("age=N matches products whose age range includes N", () => {
  assert.deepEqual(buildProductFilter({ age: 7 }), {
    ageMax: { $gte: 7 },
    ageMin: { $lte: 7 },
  });
});

test("an age band matches products whose range overlaps the band", () => {
  // A 0–3 product overlaps the 3–5 band; an 8–12 product does not.
  assert.deepEqual(buildProductFilter({ ageMin: 3, ageMax: 5 }), {
    ageMax: { $gte: 3 },
    ageMin: { $lte: 5 },
  });
});

test("price, tags, stock and text search build the expected MongoDB filter", () => {
  const f = buildProductFilter({
    category: "toys",
    minPrice: 100,
    maxPrice: 900,
    tags: ["science"],
    inStock: true,
    q: "car (fast)",
  });
  assert.equal(f.category, "toys");
  assert.deepEqual(f.price, { $gte: 100, $lte: 900 });
  assert.deepEqual(f.tags, { $in: ["science"] });
  assert.deepEqual(f.stock, { $gt: 0 });
  // Search text is escaped: brackets are matched literally, not as a regex group.
  assert.equal(f.$or[0].name.source, "car \\(fast\\)");
  assert.equal(f.$or.length, 3);
});

test("sort options map to MongoDB sort documents, name is the tie-breaker", () => {
  assert.deepEqual(buildProductSort(undefined), { name: 1 });
  assert.deepEqual(buildProductSort("price-asc"), { price: 1, name: 1 });
  assert.deepEqual(buildProductSort("price-desc"), { price: -1, name: 1 });
  assert.deepEqual(buildProductSort("rating"), { rating: -1, name: 1 });
});

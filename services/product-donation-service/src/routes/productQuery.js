/**
 * Parses and validates the query string for GET /products.
 *
 *   category, subcategory   exact match (lower-cased)
 *   q                       text search in name, description and tags
 *   age                     products suitable for a child of this age (ageMin <= age <= ageMax)
 *   ageMin, ageMax          products whose age range overlaps this range
 *   minPrice, maxPrice      price range in ₹, inclusive
 *   tags                    comma-separated; matches products with ANY of the tags
 *   inStock                 true → only products with stock > 0
 *   sort                    name (default) | price-asc | price-desc | rating
 *   page, limit             pagination; without either, the whole list is returned
 *
 * Returns { filters } or { error } (a message for a 400 response).
 */

const SORTS = ["name", "price-asc", "price-desc", "rating"];
const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 24;

function str(v) {
  if (Array.isArray(v)) v = v[0];
  if (v == null) return "";
  return String(v).trim();
}

function parseIntParam(raw, name, min, max) {
  const s = str(raw);
  if (!s) return { value: undefined };
  if (!/^\d+$/.test(s)) return { error: `${name} must be a whole number` };
  const n = Number(s);
  if (n < min || n > max) return { error: `${name} must be between ${min} and ${max}` };
  return { value: n };
}

function parseListQuery(query = {}) {
  const filters = {};

  const category = str(query.category).toLowerCase();
  if (category && category !== "all") filters.category = category;

  const subcategory = str(query.subcategory).toLowerCase();
  if (subcategory) filters.subcategory = subcategory;

  const q = str(query.q);
  if (q) {
    if (q.length > 100) return { error: "q must be 100 characters or fewer" };
    filters.q = q;
  }

  const ints = [
    ["age", 0, 18],
    ["ageMin", 0, 18],
    ["ageMax", 0, 18],
    ["minPrice", 0, 1000000],
    ["maxPrice", 0, 1000000],
    ["page", 1, 10000],
    ["limit", 1, MAX_LIMIT],
  ];
  for (const [name, min, max] of ints) {
    const r = parseIntParam(query[name], name, min, max);
    if (r.error) return { error: r.error };
    if (r.value !== undefined) filters[name] = r.value;
  }
  if (filters.ageMin !== undefined && filters.ageMax !== undefined && filters.ageMin > filters.ageMax) {
    return { error: "ageMin must not be greater than ageMax" };
  }
  if (
    filters.minPrice !== undefined &&
    filters.maxPrice !== undefined &&
    filters.minPrice > filters.maxPrice
  ) {
    return { error: "minPrice must not be greater than maxPrice" };
  }

  const tags = str(query.tags)
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tags.length > 10) return { error: "at most 10 tags" };
  if (tags.length) filters.tags = [...new Set(tags)].sort();

  const inStock = str(query.inStock).toLowerCase();
  if (inStock === "true" || inStock === "1") filters.inStock = true;

  const sort = str(query.sort).toLowerCase();
  if (sort) {
    if (!SORTS.includes(sort)) return { error: `sort must be one of: ${SORTS.join(", ")}` };
    if (sort !== "name") filters.sort = sort;
  }

  if (filters.page !== undefined && filters.limit === undefined) filters.limit = DEFAULT_LIMIT;
  if (filters.limit !== undefined && filters.page === undefined) filters.page = 1;

  return { filters };
}

module.exports = { parseListQuery, SORTS, MAX_LIMIT, DEFAULT_LIMIT };

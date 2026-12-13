const Redis = require("ioredis");

/** @type {Redis | null} */
let client = null;

const PREFIX = "km:products";

/**
 * Call before accepting traffic. If REDIS_URL is unset, caching stays disabled (no error).
 */
async function initRedis() {
  const url = process.env.REDIS_URL;
  if (!url) {
    // eslint-disable-next-line no-console
    console.log("[redis] REDIS_URL not set — response caching disabled");
    return null;
  }

  const r = new Redis(url, {
    lazyConnect: true,
    // A cache outage must never hold product API requests open indefinitely.
    connectTimeout: 3000,
    commandTimeout: 1500,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy(times) {
      if (times > 3) return null;
      return Math.min(times * 200, 1000);
    },
  });

  try {
    await r.connect();
    client = r;
    // eslint-disable-next-line no-console
    console.log("[redis] connected for product list / detail cache");
    return r;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn("[redis] connection failed — continuing without cache:", e.message);
    try {
      await r.quit();
    } catch {
      /* ignore */
    }
    client = null;
    return null;
  }
}

function isEnabled() {
  return client != null;
}

/** Filters that change the result of GET /products, in a fixed order for stable keys. */
const KEY_FILTERS = [
  "subcategory",
  "age",
  "ageMin",
  "ageMax",
  "minPrice",
  "maxPrice",
  "tags",
  "inStock",
  "sort",
  "page",
  "limit",
];

/**
 * Cache key for one product list. Every filter is part of the key, so two
 * different queries never share a cached answer:
 *   km:products:list:books:q:owl
 *   km:products:list:toys:q:|age=5|maxPrice=1000|sort=rating
 * The category stays right after "list:" so invalidateListsForCategory() can
 * clear all lists of one category with a single pattern.
 *
 * @param {string} category
 * @param {string} [q]
 * @param {object} [filters] parsed filters from routes/productQuery.js
 */
function listKey(category, q, filters = {}) {
  const cat = String(category || "all").toLowerCase();
  const qTrim = q != null ? String(q).trim().toLowerCase() : "";
  let key = `${PREFIX}:list:${cat}:q:${qTrim}`;
  for (const name of KEY_FILTERS) {
    const v = filters[name];
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) continue;
    key += `|${name}=${Array.isArray(v) ? v.join(",") : v}`;
  }
  return key;
}

function idKey(id) {
  return `${PREFIX}:id:${String(id)}`;
}

async function getJson(key) {
  if (!client) return null;
  try {
    const raw = await client.get(key);
    if (raw == null) return null;
    return JSON.parse(raw);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn("[redis] GET", key, e.message);
    return null;
  }
}

async function setJson(key, value, ttlSeconds) {
  if (!client) return;
  try {
    await client.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn("[redis] SET", key, e.message);
  }
}

async function delKey(key) {
  if (!client) return;
  try {
    await client.del(key);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn("[redis] DEL", key, e.message);
  }
}

/**
 * Invalidate all cached product lists for a category (any search query).
 * @param {string} category
 */
async function invalidateListsForCategory(category) {
  if (!client) return;
  const cat = String(category).toLowerCase();
  const pattern = `${PREFIX}:list:${cat}:*`;
  try {
    // SCAN walks the keyspace in small batches; KEYS would block Redis on a large cache.
    let cursor = "0";
    do {
      const [next, keys] = await client.scan(cursor, "MATCH", pattern, "COUNT", 200);
      cursor = next;
      if (keys.length) {
        await client.del(...keys);
      }
    } while (cursor !== "0");
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn("[redis] invalidate lists", pattern, e.message);
  }
}

/** Health check using the shared client (after initRedis). */
async function ping() {
  if (!client) return { ok: false, status: "disabled" };
  try {
    const pong = await client.ping();
    return { ok: pong === "PONG", status: "connected" };
  } catch (e) {
    return { ok: false, status: "error", detail: e.message };
  }
}

module.exports = {
  initRedis,
  isEnabled,
  listKey,
  idKey,
  getJson,
  setJson,
  delKey,
  invalidateListsForCategory,
  ping,
};

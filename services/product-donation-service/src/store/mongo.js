const mongoose = require("mongoose");
const { Product } = require("../models/Product");
const { Donation } = require("../models/Donation");
const { Notification } = require("../models/Notification");

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Turns the parsed GET /products filters (see routes/productQuery.js) into a MongoDB filter.
 * Pure function, so it is unit-tested without a database.
 */
function buildProductFilter(filters = {}) {
  const filter = {};
  if (filters.category) filter.category = String(filters.category).toLowerCase();
  if (filters.subcategory) filter.subcategory = String(filters.subcategory).toLowerCase();

  const qTrim = filters.q != null ? String(filters.q).trim() : "";
  if (qTrim) {
    const rx = new RegExp(escapeRegex(qTrim), "i");
    filter.$or = [{ name: rx }, { description: rx }, { tags: rx }];
  }

  // age=7          → the product's range must include 7 (ageMin <= 7 <= ageMax).
  // ageMin=3&ageMax=5 → the product's range must overlap 3–5 (ageMax >= 3 and ageMin <= 5).
  // Both can be combined; the stricter bound wins.
  const lowest = [filters.age, filters.ageMin].filter((n) => n !== undefined);
  const highest = [filters.age, filters.ageMax].filter((n) => n !== undefined);
  if (lowest.length) filter.ageMax = { $gte: Math.max(...lowest) };
  if (highest.length) filter.ageMin = { $lte: Math.min(...highest) };

  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    filter.price = {};
    if (filters.minPrice !== undefined) filter.price.$gte = filters.minPrice;
    if (filters.maxPrice !== undefined) filter.price.$lte = filters.maxPrice;
  }

  if (filters.tags && filters.tags.length) filter.tags = { $in: filters.tags };
  if (filters.inStock) filter.stock = { $gt: 0 };
  return filter;
}

function buildProductSort(sort) {
  switch (sort) {
    case "price-asc":
      return { price: 1, name: 1 };
    case "price-desc":
      return { price: -1, name: 1 };
    case "rating":
      return { rating: -1, name: 1 };
    default:
      return { name: 1 };
  }
}

/**
 * List products matching the filters.
 * @returns {Promise<{ items: object[], total: number }>} total = all matches, before paging
 */
async function listProducts(filters = {}) {
  const filter = buildProductFilter(filters);
  let query = Product.find(filter).sort(buildProductSort(filters.sort));
  if (filters.limit !== undefined) {
    const page = filters.page || 1;
    query = query.skip((page - 1) * filters.limit).limit(filters.limit);
  }
  const [docs, total] = await Promise.all([query.lean(), Product.countDocuments(filter)]);
  return { items: docs.map(mapProduct), total };
}

const OPTIONAL_FIELDS = ["subcategory", "ageMin", "ageMax", "tags", "stock", "rating"];

function mapProduct(doc) {
  const out = {
    id: doc._id,
    name: doc.name,
    category: doc.category,
    price: doc.price,
    description: doc.description,
  };
  for (const f of OPTIONAL_FIELDS) {
    if (doc[f] !== undefined && doc[f] !== null) out[f] = doc[f];
  }
  if (doc.image) {
    out.image = doc.image;
  }
  return out;
}

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

/** Validates the optional catalogue fields on POST /products. Returns only the fields that were sent. */
function validateOptionalFields(input) {
  const out = {};
  const intIn = (name, min, max) => {
    if (input[name] === undefined || input[name] === null || input[name] === "") return;
    const n = Number(input[name]);
    if (!Number.isInteger(n) || n < min || n > max) {
      throw badRequest(`${name} must be a whole number between ${min} and ${max}`);
    }
    out[name] = n;
  };
  intIn("ageMin", 0, 18);
  intIn("ageMax", 0, 18);
  intIn("stock", 0, 100000);
  if (out.ageMin !== undefined && out.ageMax !== undefined && out.ageMin > out.ageMax) {
    throw badRequest("ageMin must not be greater than ageMax");
  }
  if (input.rating !== undefined && input.rating !== null && input.rating !== "") {
    const r = Number(input.rating);
    if (!Number.isFinite(r) || r < 0 || r > 5) throw badRequest("rating must be between 0 and 5");
    out.rating = r;
  }
  if (input.subcategory != null && String(input.subcategory).trim()) {
    out.subcategory = String(input.subcategory).trim().toLowerCase();
  }
  if (input.tags !== undefined && input.tags !== null) {
    if (!Array.isArray(input.tags) || input.tags.some((t) => typeof t !== "string")) {
      throw badRequest("tags must be an array of strings");
    }
    const tags = [...new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))];
    if (tags.length) out.tags = tags;
  }
  return out;
}

async function getProduct(id) {
  const doc = await Product.findById(String(id)).lean();
  if (!doc) return null;
  return mapProduct(doc);
}

/**
 * Create a product. Optional `image`: URL (https://...) or Angular asset path (e.g. assets/products/x.svg).
 * Optional `id`: custom string id; otherwise a new ObjectId string is used.
 */
async function createProduct(input = {}) {
  const name = String(input.name ?? "").trim();
  const category = String(input.category ?? "").trim().toLowerCase();
  const price = Number(input.price);
  if (!name || !category || !Number.isFinite(price) || price < 0) {
    const err = new Error("name, category, and a non-negative price are required");
    err.statusCode = 400;
    throw err;
  }
  const optional = validateOptionalFields(input);
  const description = String(input.description ?? "").trim();
  const image = String(input.image ?? "").trim();
  const customId = String(input.id ?? "").trim();
  const _id = customId || String(new mongoose.Types.ObjectId());

  const exists = await Product.findById(_id).lean();
  if (exists) {
    const err = new Error("Product id already exists");
    err.statusCode = 409;
    throw err;
  }

  const doc = await Product.create({
    _id,
    name,
    category,
    price,
    description,
    ...optional,
    ...(image ? { image } : {}),
  });
  return mapProduct(doc.toObject());
}

async function createDonation({ userId, items, note }) {
  const d = new Donation({
    userId,
    items,
    note: note || null,
    status: "approved",
  });
  await d.save();
  return d.toJSON();
}

async function listDonationsByUser(userId) {
  const docs = await Donation.find({ userId: String(userId) }).sort({ createdAt: -1 }).lean();
  return docs.map((doc) => {
    const row = { ...doc };
    row.id = row._id;
    delete row._id;
    if (row.createdAt) {
      row.createdAt = new Date(row.createdAt).toISOString();
    }
    return row;
  });
}

/**
 * Persist an in-app notification (used by the notification worker or sync fallback).
 */
async function createNotification({ userId, type, title, body, meta }) {
  const n = new Notification({
    userId: String(userId),
    type: String(type),
    title: String(title ?? "").trim() || "Notice",
    body: String(body ?? ""),
    read: false,
    meta: meta && typeof meta === "object" ? meta : {},
  });
  await n.save();
  return n.toJSON();
}

async function listNotificationsByUser(userId, { limit = 50 } = {}) {
  const docs = await Notification.find({ userId: String(userId) })
    .sort({ createdAt: -1 })
    .limit(Math.min(Number(limit) || 50, 100))
    .lean();
  return docs.map((doc) => {
    const row = { ...doc };
    row.id = row._id;
    delete row._id;
    if (row.createdAt) {
      row.createdAt = new Date(row.createdAt).toISOString();
    }
    return row;
  });
}

async function markNotificationRead(userId, notificationId) {
  const r = await Notification.updateOne(
    { _id: String(notificationId), userId: String(userId) },
    { $set: { read: true } },
  );
  return r.matchedCount > 0;
}

/** Used by notification worker to avoid duplicate rows when API already saved the notification. */
async function hasNotificationForDonation(userId, donationId) {
  if (donationId == null || donationId === "") return false;
  const n = await Notification.findOne({
    userId: String(userId),
    "meta.donationId": donationId,
  }).lean();
  return !!n;
}

module.exports = {
  buildProductFilter,
  buildProductSort,
  listProducts,
  getProduct,
  createProduct,
  createDonation,
  listDonationsByUser,
  createNotification,
  listNotificationsByUser,
  markNotificationRead,
  hasNotificationForDonation,
};

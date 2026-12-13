const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    /** e.g. picture-books, stem-kits, outerwear */
    subcategory: { type: String },
    price: { type: Number, required: true },
    description: { type: String, default: "" },
    /** Optional: URL (https://...) or app path (e.g. assets/products/foo.svg) */
    image: { type: String, default: "" },
    /** Suitable age range in years, inclusive (0–18). */
    ageMin: { type: Number },
    ageMax: { type: Number },
    /** Lower-case keywords used by filters and the gift helper (science, bedtime, …). */
    tags: { type: [String], default: undefined },
    stock: { type: Number },
    /** Average customer rating, 0–5. */
    rating: { type: Number },
  },
  { collection: "products" }
);

// Same indexes as db/kids_marketplace_init.js (the seed is the source of truth on the VMs).
productSchema.index({ category: 1, price: 1 });
productSchema.index({ ageMin: 1, ageMax: 1 });
productSchema.index({ tags: 1 });

productSchema.set("toJSON", {
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

module.exports = {
  Product: mongoose.model("Product", productSchema),
};

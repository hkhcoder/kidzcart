const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { stubModule, startApp, fake } = require("./helpers");

const store = stubModule("store/mongo.js", ["createDonation", "createNotification", "listDonationsByUser"]);
const couponClient = stubModule("clients/orderCouponClient.js", ["generateCoupon"]);
const queue = stubModule("queue/rabbitmq.js", ["isQueueMode", "publishNotificationJob", "publishDonationCouponJob"]);

const { donationsRouter } = require("../src/routes/donations");

const coupon = { code: "DONATE-ABC123", discount: 10 };
let app;

beforeEach(async () => {
  if (app) await app.close();
  Object.assign(store, {
    createDonation: fake(async (d) => ({ id: "d1", status: "approved", ...d })),
    createNotification: fake(async (n) => n),
    listDonationsByUser: fake(async () => []),
  });
  couponClient.generateCoupon = fake(async () => coupon);
  Object.assign(queue, {
    isQueueMode: () => true,
    publishNotificationJob: fake(),
    publishDonationCouponJob: fake(async () => ({ ok: true })),
  });
  app = await startApp((a) => a.use("/donations", express.json(), donationsRouter));
});
after(() => app && app.close());

const donate = (body) =>
  fetch(`${app.url}/donations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test("a donation is saved and returns a 10% coupon straight away", async () => {
  const res = await donate({ userId: "u1", items: [{ name: "Old toy", category: "toys" }] });

  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.donation.id, "d1");
  assert.deepEqual(body.coupon, coupon);
  assert.deepEqual(couponClient.generateCoupon.calls[0][0], { userId: "u1", discount: 10 });
});

test("a donation creates an in-app notification and publishes it to RabbitMQ", async () => {
  await donate({ userId: "u1", items: [{ name: "Book" }] });

  assert.equal(store.createNotification.calls.length, 1);
  assert.equal(store.createNotification.calls[0][0].type, "donation_received");
  assert.equal(queue.publishNotificationJob.calls.length, 1);
  assert.equal(queue.publishNotificationJob.calls[0][0].meta.donationId, "d1");
});

test("a RabbitMQ outage does not block the donation", async () => {
  queue.publishNotificationJob = fake(async () => {
    throw new Error("broker down");
  });

  const res = await donate({ userId: "u1", items: [{ name: "Book" }] });

  assert.equal(res.status, 201);
  assert.deepEqual((await res.json()).coupon, coupon);
});

test("without RabbitMQ configured, nothing is published", async () => {
  queue.isQueueMode = () => false;

  const res = await donate({ userId: "u1", items: [{ name: "Book" }] });

  assert.equal(res.status, 201);
  assert.equal(queue.publishNotificationJob.calls.length, 0);
});

test("a coupon that works straight away is not sent to the coupon queue", async () => {
  await donate({ userId: "u1", items: [{ name: "Book" }] });

  assert.equal(queue.publishDonationCouponJob.calls.length, 0);
});

test("if the marketplace service fails, the coupon job goes to RabbitMQ for coupon-worker", async () => {
  couponClient.generateCoupon = fake(async () => {
    throw new Error("Order service error (503)");
  });

  const res = await donate({ userId: "u1", items: [{ name: "Book" }] });

  assert.equal(res.status, 201);
  assert.deepEqual((await res.json()).coupon, { queued: true });
  assert.deepEqual(queue.publishDonationCouponJob.calls[0][0], { userId: "u1", discount: 10, donationId: "d1" });
});

test("if the marketplace fails and the coupon job cannot be queued, the donation reports the coupon error", async () => {
  couponClient.generateCoupon = fake(async () => {
    throw new Error("Order service error (503)");
  });
  queue.publishDonationCouponJob = fake(async () => ({ ok: false, reason: "publish_error" }));

  const res = await donate({ userId: "u1", items: [{ name: "Book" }] });

  assert.equal(res.status, 201);
  assert.deepEqual((await res.json()).coupon, { error: "Order service error (503)" });
});

test("without RabbitMQ, a marketplace failure is reported and nothing is queued", async () => {
  queue.isQueueMode = () => false;
  couponClient.generateCoupon = fake(async () => {
    throw new Error("Order service error (503)");
  });

  const res = await donate({ userId: "u1", items: [{ name: "Book" }] });

  assert.deepEqual((await res.json()).coupon, { error: "Order service error (503)" });
  assert.equal(queue.publishDonationCouponJob.calls.length, 0);
});

test("a donation without userId or items is rejected with 400", async () => {
  for (const body of [{ items: [{ name: "Book" }] }, { userId: "u1" }, { userId: "u1", items: [] }]) {
    const res = await donate(body);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal(store.createDonation.calls.length, 0);
});

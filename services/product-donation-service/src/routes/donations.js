const express = require("express");
const { createDonation, listDonationsByUser, createNotification } = require("../store/mongo");
const { generateCoupon } = require("../clients/orderCouponClient");
const { publishNotificationJob, publishDonationCouponJob, isQueueMode } = require("../queue/rabbitmq");

const donationsRouter = express.Router();

async function generateCouponSync(userId) {
  try {
    return await generateCoupon({ userId, discount: 10 });
  } catch (e) {
    return { error: e.message };
  }
}

// POST /donations
// Body: { userId: "123", items: [{ name, category }], note? }
donationsRouter.post("/", async (req, res, next) => {
  try {
    const { userId, items, note } = req.body || {};
    if (!userId || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "userId and items are required" });
    }

    const donation = await createDonation({ userId, items, note });

    const notifPayload = {
      userId,
      type: "donation_received",
      title: "Thanks for donating!",
      body: "Use your thank-you discount at checkout — see the code on this page after donating.",
      meta: { donationId: donation.id },
    };
    // Always save in-app notification here so the UI sees it even if the worker was down.
    try {
      await createNotification(notifPayload);
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn("[donations] createNotification failed:", e.message);
    }
    if (isQueueMode()) {
      // Notification fan-out is best-effort. The in-app notification has already
      // been persisted in MongoDB, so a broker outage must not block the donation.
      try {
        await publishNotificationJob(notifPayload);
      } catch (e) {
        console.warn("[donations] RabbitMQ notification publish skipped:", e.message);
      }
    }

    // Generate the coupon in this request so the page can show coupon.code straight away.
    // If the marketplace service is down, hand the job to coupon-worker through RabbitMQ
    // (km.donation.coupon): it retries until the marketplace is back, then sends the code
    // as an in-app notification. The page shows "on its way" for { queued: true }.
    let coupon = await generateCouponSync(userId);
    if (coupon.error && isQueueMode()) {
      const job = await publishDonationCouponJob({ userId, discount: 10, donationId: donation.id });
      if (job.ok) {
        coupon = { queued: true };
      } else {
        console.warn("[donations] coupon job not queued:", job.reason, job.detail || "");
      }
    }

    res.status(201).json({ donation, coupon });
  } catch (e) {
    next(e);
  }
});

// GET /donations?userId=123
donationsRouter.get("/", async (req, res, next) => {
  try {
    const { userId } = req.query;
    if (!userId) return res.status(400).json({ message: "userId is required" });
    const list = await listDonationsByUser(String(userId));
    res.json(list);
  } catch (e) {
    next(e);
  }
});

module.exports = { donationsRouter };


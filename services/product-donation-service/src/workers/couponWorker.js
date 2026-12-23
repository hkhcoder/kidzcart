require("dotenv").config();

const mongoose = require("mongoose");
const { generateCoupon } = require("../clients/orderCouponClient");
const { createNotification } = require("../store/mongo");
const { QUEUE_NAME } = require("../queue/rabbitmq");
const { waitForRabbitConnection } = require("./waitForRabbit");

const url = process.env.RABBITMQ_URL;
if (!url || !String(url).trim()) {
  // eslint-disable-next-line no-console
  console.log(
    "[coupon-worker] RABBITMQ_URL not set — worker skipped (donations still generate coupons in API).",
  );
  process.exit(0);
}

const mongoUri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/kids_marketplace";
// Wait before putting a failed job back on the queue, so a marketplace outage
// does not turn into a tight retry loop that floods the logs.
const RETRY_DELAY_MS = Number(process.env.COUPON_RETRY_DELAY_MS) || 5000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The donation API publishes a job here only when its own coupon call failed
// (marketplace down). This worker retries until the marketplace answers, then
// tells the user the code with an in-app notification.
async function main() {
  const conn = await waitForRabbitConnection(url, "coupon-worker");
  await mongoose.connect(mongoUri);
  // eslint-disable-next-line no-console
  console.log("[coupon-worker] MongoDB connected");
  const ch = await conn.createChannel();
  await ch.assertQueue(QUEUE_NAME, { durable: true });
  await ch.prefetch(1);

  // eslint-disable-next-line no-console
  console.log(`Coupon worker listening on queue "${QUEUE_NAME}"`);

  ch.consume(
    QUEUE_NAME,
    async (msg) => {
      if (!msg) return;
      let data;
      try {
        data = JSON.parse(msg.content.toString());
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error("Invalid JSON in message, ack and drop:", e.message);
        ch.ack(msg);
        return;
      }

      const userId = data.userId;
      const discount = Number(data.discount) || 10;
      if (!userId) {
        // eslint-disable-next-line no-console
        console.error("Missing userId in message, ack and drop");
        ch.ack(msg);
        return;
      }

      let coupon;
      try {
        coupon = await generateCoupon({ userId, discount });
      } catch (e) {
        const status = e.status;
        const requeue = status == null || status >= 500;
        // eslint-disable-next-line no-console
        console.error(`Coupon generation failed for user ${userId}:`, e.message, requeue ? "(retry)" : "(drop)");
        if (requeue) await sleep(RETRY_DELAY_MS);
        ch.nack(msg, false, requeue);
        return;
      }

      // eslint-disable-next-line no-console
      console.log(`Coupon generated for user ${userId}:`, coupon?.code ?? coupon);
      try {
        await createNotification({
          userId,
          type: "coupon_ready",
          title: "Your thank-you coupon is ready",
          body: `Use code ${coupon?.code} at checkout for ${discount}% off.`,
          meta: { couponForDonation: data.donationId ?? null, code: coupon?.code ?? null },
        });
      } catch (e) {
        // The coupon exists in the marketplace (it shows on the profile page), so
        // do not retry the job and create a second coupon; just log it.
        // eslint-disable-next-line no-console
        console.error(`Coupon notification not saved for user ${userId}:`, e.message);
      }
      ch.ack(msg);
    },
    { noAck: false },
  );

  conn.on("error", (err) => {
    // eslint-disable-next-line no-console
    console.error("RabbitMQ connection error:", err.message);
  });
  conn.on("close", () => {
    // eslint-disable-next-line no-console
    console.error("RabbitMQ connection closed");
    process.exit(1);
  });
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  process.exit(1);
});

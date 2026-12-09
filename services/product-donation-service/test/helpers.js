// Small helpers so route tests run without MongoDB, Redis, RabbitMQ or the marketplace service.
const path = require("node:path");
const express = require("express");

const SRC = path.join(__dirname, "..", "src");

/**
 * Replace a src/ module with a stub before anything requires it.
 *
 * Route files destructure their imports when they load
 * (const { listProducts } = require("../store/mongo")), so the stub exports
 * fixed forwarding functions; tests change behaviour by assigning to the
 * returned `impl` object. Each test file runs in its own process (node --test),
 * so stubs don't leak between files.
 */
function stubModule(relativePath, names) {
  const resolved = require.resolve(path.join(SRC, relativePath));
  const impl = {};
  const exports = {};
  for (const name of names) {
    exports[name] = (...args) => impl[name](...args);
  }
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return impl;
}

/** Start an express app on a random free port; returns { url, close }. */
async function startApp(mount) {
  const app = express();
  mount(app);
  // Same JSON error shape as an unhandled error in the real server.
  app.use((err, _req, res, _next) => res.status(500).json({ message: err.message }));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/** Record calls to a fake function. */
function fake(impl = async () => undefined) {
  const fn = async (...args) => {
    fn.calls.push(args);
    return impl(...args);
  };
  fn.calls = [];
  return fn;
}

module.exports = { stubModule, startApp, fake };

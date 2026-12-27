// CJS wrapper: loads the real ESM handler (api.mjs) via dynamic import.
// Uses path relative to this file so it resolves both in source and in /var/task.
const path = require("path");
module.exports.handler = async (event, context) => {
  const mod = await import(path.join(__dirname, "api.mjs"));
  return mod.handler(event, context);
};

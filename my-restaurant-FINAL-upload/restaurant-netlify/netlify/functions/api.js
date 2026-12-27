// CJS wrapper: loads the real ESM handler (api.mjs) via dynamic import.
module.exports.handler = async (event, context) => {
  const mod = await import("./api.mjs");
  return mod.handler(event, context);
};

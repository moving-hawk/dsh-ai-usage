window.__ModuleLoader__.load({ id: "@moving-hawk/dsh-ai-usage", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
// src/client/index.ts
/**
* Placeholder Client entry (Phase 1).
*
* Phase 2 replaces this module with the sidebar + main panel registration and
* React components. It stays a valid no-op plugin so `dist/client.js` loads.
*/
const name = "ai-usage-client";
function apply() {}

exports.apply = apply;
exports.name = name;
return module.exports; } });
/** Read a field from req.body (JSON or multipart FormData) */
function field(body, key, fallback = undefined) {
  if (!body || body[key] === undefined || body[key] === null || body[key] === '') {
    return fallback;
  }
  return body[key];
}

function asString(v) {
  if (v === undefined || v === null) return '';
  return String(v).trim();
}

function asBool(v, defaultVal = true) {
  if (v === undefined || v === null || v === '') return defaultVal;
  if (typeof v === 'boolean') return v;
  const s = String(v).toLowerCase();
  if (s === '1' || s === 'true' || s === 'yes' || s === 'on') return true;
  if (s === '0' || s === 'false' || s === 'no' || s === 'off') return false;
  return defaultVal;
}

function asId(v) {
  if (v === undefined || v === null || v === '') return null;
  return String(v);
}

module.exports = { field, asString, asBool, asId };

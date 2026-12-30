function sendJSON(res, data, code = 200) {
  res.status(code).json(data);
}

module.exports = { sendJSON };

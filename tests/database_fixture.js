"use strict";
const {execFileSync} = require("node:child_process");
const path = require("node:path");
module.exports = JSON.parse(execFileSync(process.env.PYTHON || "python3",
  [path.join(__dirname, "database_fixture.py")], {encoding:"utf8", maxBuffer:32*1024*1024}));

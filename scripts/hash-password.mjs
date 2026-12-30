import crypto from "node:crypto";

const password = process.argv[2];
if (!password) {
  console.error("Usage: node scripts/hash-password.mjs <password>");
  process.exit(1);
}

const salt = crypto.randomBytes(12).toString("hex");
const hash = crypto
  .createHash("sha256")
  .update(`${salt}:${password}`)
  .digest("hex");

console.log(`sha256$${salt}$${hash}`);

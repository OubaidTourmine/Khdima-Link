import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(process.cwd(), ".env");
const force = process.argv.includes("--force");
const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
const existingPrivateKey = existing.match(/^JWT_PRIVATE_KEY_B64=(.*)$/m)?.[1];

if (existingPrivateKey && !force) {
    console.error("JWT_PRIVATE_KEY_B64 already exists in .env. Pass --force to replace it.");
    process.exit(1);
}

const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519", {
    privateKeyEncoding: { type: "pkcs8", format: "der" },
    publicKeyEncoding: { type: "spki", format: "der" },
});
const privateKeyB64 = privateKey.toString("base64");
const publicKeyB64 = publicKey.toString("base64");
const lines = existing.split(/\r?\n/).filter((line) =>
    !line.startsWith("JWT_PRIVATE_KEY_B64=") && !line.startsWith("JWT_PUBLIC_KEY_B64="),
);

while (lines.length && lines[lines.length - 1] === "") lines.pop();
lines.push(`JWT_PRIVATE_KEY_B64=${privateKeyB64}`, `JWT_PUBLIC_KEY_B64=${publicKeyB64}`);
fs.writeFileSync(envPath, `${lines.join("\n")}\n`, { mode: 0o600 });
console.log(`JWT_PUBLIC_KEY_B64=${publicKeyB64}`);

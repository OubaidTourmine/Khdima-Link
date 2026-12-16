import { generateKeyPairSync, randomUUID, sign } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
process.env.JWT_PUBLIC_KEY_B64 = publicKey.export({ type: "spki", format: "der" }).toString("base64");
delete process.env.RABBITMQ_URL;

function encode(value: object) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function identityHeaders(sub: string, role?: string) {
  const iat = Math.floor(Date.now() / 1000);
  const header = encode({ alg: "EdDSA", typ: "JWT" });
  const claims = encode({ sub, role, iat, exp: iat + 300, jti: randomUUID(), iss: "hireflow-identity" });
  const input = header + "." + claims;
  const signature = sign(null, Buffer.from(input), privateKey).toString("base64url");
  return { authorization: "Bearer " + input + "." + signature };
}

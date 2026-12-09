import argon2, { argon2id, type HashOptions } from "argon2";

const options: HashOptions = {
    type: argon2id,
    memoryCost: 65_536,
    timeCost: 3,
    parallelism: 4,
};

const dummyHash = argon2.hash("hireflow-identity-dummy-password", options);

export function hashPassword(password: string) {
    return argon2.hash(password, options);
}

export function verifyPassword(hash: string, password: string) {
    return argon2.verify(hash, password);
}

export async function verifyDummy(password: string) {
    await argon2.verify(await dummyHash, password);
}

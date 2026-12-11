import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyArgon2, normalizeArgon2 } from "../../packages/loopar/core/auth/password-hash.ts";

// Made by the `argon2` package (Loopar before Bun) for "correct horse battery".
const LEGACY = "$argon2id$v=19$m=65536,p=4,t=3$kUgT2mpkaa7UsC3jXE3yvg$Y4JhRNKT1BAXiQB+mOkGivzdpgiiVw4/U9+hK9Nuvo0";

test("passwords hashed before Bun still verify (parameters in m,p,t order)", async () => {
  assert.equal(await verifyArgon2("correct horse battery", LEGACY), true);
  assert.equal(await verifyArgon2("wrong", LEGACY), false);
});

test("the parameters are reordered, nothing else", () => {
  assert.equal(
    normalizeArgon2(LEGACY),
    "$argon2id$v=19$m=65536,t=3,p=4$kUgT2mpkaa7UsC3jXE3yvg$Y4JhRNKT1BAXiQB+mOkGivzdpgiiVw4/U9+hK9Nuvo0",
  );
  const bunOrder = "$argon2id$v=19$m=65536,t=3,p=1$abc$def";
  assert.equal(normalizeArgon2(bunOrder), bunOrder);
});

test("new hashes are argon2id and verify", async () => {
  const hash = await hashPassword("n3w-pass");
  assert.match(hash, /^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
  assert.equal(await verifyArgon2("n3w-pass", hash), true);
  assert.equal(await verifyArgon2("other", hash), false);
});

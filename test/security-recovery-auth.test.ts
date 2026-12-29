import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signRecoveryAttestation, verifyRecoveryAttestation } from "../src/modules/security-recovery-auth.js";

const receipt = "a".repeat(64);
const binding = "b".repeat(64);

describe("recovery receipt producer attestation", () => {
  it("accepts only the trusted producer, receipt, scope and generation", () => {
    const keys = generateKeyPairSync("ed25519");
    const other = generateKeyPairSync("ed25519");
    const input = { receipt, binding, generation: 7, ...keys };
    const attestation = signRecoveryAttestation(input);
    const trusted = { receipt, binding, generation: 7, publicKey: keys.publicKey };
    expect(verifyRecoveryAttestation(attestation, trusted)).toBe(true);
    expect(verifyRecoveryAttestation(attestation, { ...trusted, publicKey: other.publicKey })).toBe(false);
    expect(verifyRecoveryAttestation(attestation, { ...trusted, receipt: "c".repeat(64) })).toBe(false);
    expect(verifyRecoveryAttestation(attestation, { ...trusted, binding: "c".repeat(64) })).toBe(false);
    expect(verifyRecoveryAttestation(attestation, { ...trusted, generation: 8 })).toBe(false);
    expect(verifyRecoveryAttestation({ ...attestation, generation: 8 }, { ...trusted, generation: 8 })).toBe(false);
    expect(verifyRecoveryAttestation({ ...attestation, receipt: "c".repeat(64) }, { ...trusted, receipt: "c".repeat(64) })).toBe(false);
  });

  it("rejects malformed, noncanonical and mismatched key material", () => {
    const keys = generateKeyPairSync("ed25519");
    const other = generateKeyPairSync("ed25519");
    const input = { receipt, binding, generation: 1, ...keys };
    const attestation = signRecoveryAttestation(input);
    const wrongType = generateKeyPairSync("x25519");
    expect(() => signRecoveryAttestation({ ...input, publicKey: wrongType.publicKey })).toThrow("verification key");
    expect(() => signRecoveryAttestation({ ...input, privateKey: wrongType.privateKey })).toThrow("signing key");
    expect(verifyRecoveryAttestation(attestation, { ...input, publicKey: keys.privateKey })).toBe(false);
    expect(verifyRecoveryAttestation({ ...attestation, signature: 42 }, input)).toBe(false);
    expect(() => signRecoveryAttestation({ ...input, publicKey: other.publicKey })).toThrow("do not match");
    expect(() => signRecoveryAttestation({ ...input, generation: 0 })).toThrow();
    expect(() => signRecoveryAttestation({ ...input, receipt: [receipt] as unknown as string })).toThrow();
    expect(() => signRecoveryAttestation({ ...input, binding: { toString: () => binding } as unknown as string })).toThrow();
    expect(verifyRecoveryAttestation({ ...attestation, receipt: [receipt] }, { ...input, receipt: [receipt] as unknown as string })).toBe(false);
    for (const bad of [null, {}, { ...attestation, extra: true }, { ...attestation, signature: attestation.signature + "=" },
      { ...attestation, signature: Buffer.alloc(64).toString("base64") }]) {
      expect(verifyRecoveryAttestation(bad, input)).toBe(false);
    }
  });
});

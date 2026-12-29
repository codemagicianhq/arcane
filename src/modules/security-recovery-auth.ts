/**
 * Detached producer attestations for recovery receipts. The coordinator accepts publication only for its current reservation.
 * The verifier must obtain its public key and current generation from trusted
 * configuration outside the checkout. Signing alone does not prove that the
 * signer scanned the inputs, and comparing a generation does not fence writes.
 */
import { createHash, sign, verify, type KeyObject } from "node:crypto";

const HASH = /^[a-f0-9]{64}$/;
const DOMAIN = "arcane-security-recovery-receipt-v1\0";

type Claims = { version: 1; producer: string; receipt: string; binding: string; generation: number };
export type RecoveryAttestation = Claims & { signature: string };

function publicIdentity(key: KeyObject): string {
  if (key.type !== "public" || key.asymmetricKeyType !== "ed25519") throw new Error("Invalid recovery verification key");
  return createHash("sha256").update(key.export({ format: "der", type: "spki" })).digest("hex");
}
function validClaims(value: Claims): boolean {
  return value.version === 1 && typeof value.producer === "string" && typeof value.receipt === "string" && typeof value.binding === "string"
    && HASH.test(value.producer) && HASH.test(value.receipt) && HASH.test(value.binding)
    && Number.isSafeInteger(value.generation) && value.generation > 0;
}
function message(claims: Claims): Buffer {
  return Buffer.from(DOMAIN + JSON.stringify(claims));
}

/** The caller controls and protects the key; never source it from the checkout. */
export function signRecoveryAttestation(input: {
  receipt: string; binding: string; generation: number; privateKey: KeyObject; publicKey: KeyObject;
}): RecoveryAttestation {
  if (input.privateKey.type !== "private" || input.privateKey.asymmetricKeyType !== "ed25519") throw new Error("Invalid recovery signing key");
  const claims: Claims = { version: 1, producer: publicIdentity(input.publicKey), receipt: input.receipt,
    binding: input.binding, generation: input.generation };
  if (!validClaims(claims)) throw new Error("Invalid recovery attestation claims");
  const signature = sign(null, message(claims), input.privateKey);
  if (!verify(null, message(claims), input.publicKey, signature)) throw new Error("Recovery keys do not match");
  return { ...claims, signature: signature.toString("base64") };
}

/** Verify against independently trusted values; this does not read or adopt a receipt. */
export function verifyRecoveryAttestation(value: unknown, expected: {
  receipt: string; binding: string; generation: number; publicKey: KeyObject;
}): boolean {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)
      || Object.keys(value).sort().join(",") !== "binding,generation,producer,receipt,signature,version") return false;
    const data = value as RecoveryAttestation;
    const claims: Claims = { version: data.version, producer: data.producer, receipt: data.receipt,
      binding: data.binding, generation: data.generation };
    if (!validClaims(claims) || claims.producer !== publicIdentity(expected.publicKey) || claims.receipt !== expected.receipt
      || claims.binding !== expected.binding || claims.generation !== expected.generation || typeof data.signature !== "string") return false;
    const signature = Buffer.from(data.signature, "base64");
    return signature.length === 64 && signature.toString("base64") === data.signature
      && verify(null, message(claims), expected.publicKey, signature);
  } catch { return false; }
}

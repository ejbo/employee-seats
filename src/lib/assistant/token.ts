import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export interface ProposalEnvelope<T = unknown> { actorId: string; nonce: string; expires: number; payload: T }
export function signProposal<T>(actorId: string, payload: T, secret: string, now = Date.now()) {
  const envelope: ProposalEnvelope<T> = { actorId, nonce: randomUUID(), expires: now + 15 * 60_000, payload };
  const data = Buffer.from(JSON.stringify(envelope)).toString("base64url");
  const signature = createHmac("sha256", secret).update(`office-proposal:v1:${data}`).digest("base64url");
  return { token: `${data}.${signature}`, expiresAt: new Date(envelope.expires).toISOString() };
}
export function verifyProposal(token: string, actorId: string, secret: string, now = Date.now()): ProposalEnvelope {
  const parts = token.split(".");
  if (parts.length !== 2 || token.length > 8_000_000) throw new Error("invalid_proposal");
  const expected = createHmac("sha256", secret).update(`office-proposal:v1:${parts[0]}`).digest();
  const supplied = Buffer.from(parts[1], "base64url");
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) throw new Error("invalid_proposal");
  const data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as ProposalEnvelope;
  if (data.actorId !== actorId || !data.nonce || !Number.isFinite(data.expires)) throw new Error("invalid_proposal");
  if (data.expires <= now) throw new Error("proposal_expired");
  return data;
}

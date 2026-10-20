"use client";
import type { SupabaseClient } from "@supabase/supabase-js";

// Passkeys, done in two steps so PassPal can shape the request:
// - It remembers which passkey lives on this phone (only its public id, kept in localStorage) and asks for
//   exactly that one, so phones that allow it skip the "choose a passkey" sheet and go straight to the
//   fingerprint / face prompt.
// - It hints that the phone's own screen lock should be used (not a QR code or security key).
// The phone always shows its own short confirmation; that part belongs to the phone, not to websites.

const KEY = "pp-pk-cred";
type Json = Record<string, unknown>;

const b64urlToBuf = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out.buffer;
};
const bufToB64url = (buf: ArrayBuffer) => {
  let s = "";
  for (const x of new Uint8Array(buf)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const savedCredential = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const saveCredential = (id: string) => { try { localStorage.setItem(KEY, id); } catch {} };
export const forgetCredential = () => { try { localStorage.removeItem(KEY); } catch {} };

function toRequestOptions(o: Json, only: string | null): PublicKeyCredentialRequestOptions {
  const allow = only ? [{ id: only, type: "public-key" }] : ((o.allowCredentials as Json[] | undefined) ?? []);
  return {
    ...(o as object),
    challenge: b64urlToBuf(o.challenge as string),
    allowCredentials: allow.map((c) => ({ ...(c as object), type: "public-key", id: b64urlToBuf(c.id as string) })) as PublicKeyCredentialDescriptor[],
    hints: ["client-device"],
  } as unknown as PublicKeyCredentialRequestOptions;
}

function toCreationOptions(o: Json): PublicKeyCredentialCreationOptions {
  const user = o.user as Json;
  return {
    ...(o as object),
    challenge: b64urlToBuf(o.challenge as string),
    user: { ...user, id: b64urlToBuf(user.id as string) },
    excludeCredentials: ((o.excludeCredentials as Json[] | undefined) ?? []).map((c) => ({ ...(c as object), type: "public-key", id: b64urlToBuf(c.id as string) })),
    hints: ["client-device"],
  } as unknown as PublicKeyCredentialCreationOptions;
}

function serializeAssertion(c: PublicKeyCredential) {
  if (typeof c.toJSON === "function") return c.toJSON();
  const r = c.response as AuthenticatorAssertionResponse;
  return {
    id: c.id, rawId: c.id, type: "public-key", clientExtensionResults: c.getClientExtensionResults(),
    authenticatorAttachment: c.authenticatorAttachment ?? undefined,
    response: {
      authenticatorData: bufToB64url(r.authenticatorData), clientDataJSON: bufToB64url(r.clientDataJSON),
      signature: bufToB64url(r.signature), userHandle: r.userHandle ? bufToB64url(r.userHandle) : undefined,
    },
  };
}

function serializeAttestation(c: PublicKeyCredential) {
  if (typeof c.toJSON === "function") return c.toJSON();
  const r = c.response as AuthenticatorAttestationResponse;
  return {
    id: c.id, rawId: c.id, type: "public-key", clientExtensionResults: c.getClientExtensionResults(),
    authenticatorAttachment: c.authenticatorAttachment ?? undefined,
    response: { attestationObject: bufToB64url(r.attestationObject), clientDataJSON: bufToB64url(r.clientDataJSON), transports: r.getTransports?.() },
  };
}

type Result = { userId: string | null; error: unknown };

// Sign in with a passkey. `conditional` = offer it in the email box's autofill instead of a pop-up.
export async function signInWithPasskeyHere(sb: SupabaseClient, opts: { conditional?: boolean; signal?: AbortSignal } = {}): Promise<Result> {
  const attempt = async (only: string | null): Promise<Result & { quick?: boolean }> => {
    const { data: start, error } = await sb.auth.passkey.startAuthentication();
    if (error || !start) return { userId: null, error };
    const began = Date.now();
    let cred: PublicKeyCredential | null = null;
    try {
      cred = (await navigator.credentials.get({
        publicKey: toRequestOptions(start.options as unknown as Json, opts.conditional ? null : only),
        ...(opts.conditional ? { mediation: "conditional" as CredentialMediationRequirement } : {}),
        signal: opts.signal,
      })) as PublicKeyCredential | null;
    } catch (e) {
      return { userId: null, error: e, quick: Date.now() - began < 1500 };
    }
    if (!cred) return { userId: null, error: new Error("NotAllowedError: no credential") };
    const { data, error: vErr } = await sb.auth.passkey.verifyAuthentication({
      challengeId: start.challenge_id, credential: serializeAssertion(cred) as never,
    });
    if (vErr || !data?.user) return { userId: null, error: vErr ?? new Error("verify failed") };
    saveCredential(cred.id);
    return { userId: data.user.id, error: null };
  };

  const only = opts.conditional ? null : savedCredential();
  const first = await attempt(only);
  // The remembered passkey may have been removed, belong to someone else on a shared phone, or be rejected by
  // the server: after any failure with it, forget it so the next try offers every PassPal passkey. If the
  // phone refused at once (it doesn't have that passkey), try again straight away with the full list.
  if (first.error && only && !opts.signal?.aborted) {
    forgetCredential();
    if (first.quick) return attempt(null);
  }
  return first;
}

// Add a passkey for the signed-in student on this device.
export async function registerPasskeyHere(sb: SupabaseClient): Promise<{ id: string | null; error: unknown }> {
  const { data: start, error } = await sb.auth.passkey.startRegistration();
  if (error || !start) return { id: null, error };
  let cred: PublicKeyCredential | null = null;
  try {
    cred = (await navigator.credentials.create({ publicKey: toCreationOptions(start.options as unknown as Json) })) as PublicKeyCredential | null;
  } catch (e) {
    return { id: null, error: e };
  }
  if (!cred) return { id: null, error: new Error("NotAllowedError: no credential") };
  const { data, error: vErr } = await sb.auth.passkey.verifyRegistration({
    challengeId: start.challenge_id, credential: serializeAttestation(cred) as never,
  });
  if (vErr || !data) return { id: null, error: vErr ?? new Error("verify failed") };
  saveCredential(cred.id);
  return { id: data.id, error: null };
}

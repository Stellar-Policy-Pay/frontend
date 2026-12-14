import { ownerApi, type PasskeyConfig } from "./api";

export async function signInWithPasskey(mode: "register" | "login", config: PasskeyConfig) {
  const { browserSupportsWebAuthn, startAuthentication, startRegistration } = await import("@simplewebauthn/browser");
  if (!browserSupportsWebAuthn()) throw new Error("This browser does not support passkeys on this site.");
  if (window.location.hostname !== config.rpId) {
    throw new Error(`Open the workspace at ${config.rpId} to use your passkey.`);
  }

  if (mode === "register") {
    const { id, options } = await ownerApi.passkeyRegistrationOptions();
    if (options.rp.id !== config.rpId) throw new Error("The passkey registration was prepared for a different site.");
    return ownerApi.verifyPasskey(id, await startRegistration({ optionsJSON: options }));
  }

  const { id, options } = await ownerApi.passkeyLoginOptions();
  if (options.rpId !== config.rpId) throw new Error("The passkey sign-in was prepared for a different site.");
  return ownerApi.verifyPasskey(id, await startAuthentication({ optionsJSON: options }));
}

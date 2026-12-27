import { randomUUID } from "node:crypto";
import * as oidc from "openid-client";

// OpenID Connect sign-in for Microsoft Entra ID, Google Workspace, Okta and similar services.
const { OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_ID_CLAIM } =
  process.env;
export const ssoLabel =
  OIDC_ISSUER && OIDC_CLIENT_ID
    ? process.env.OIDC_LABEL || "company account"
    : null;
export function singleSignOn({ site, production, resolve, signIn }) {
  const redirect = site + "/api/sso/callback";
  const pending = new Map();
  let discovery;
  function configuration() {
    discovery ??= oidc
      .discovery(
        new URL(OIDC_ISSUER),
        OIDC_CLIENT_ID,
        OIDC_CLIENT_SECRET,
        undefined,
        production ? undefined : { execute: [oidc.allowInsecureRequests] },
      )
      .catch((e) => {
        discovery = null;
        throw e;
      });
    return discovery;
  }
  const cookie = {
    httpOnly: true,
    secure: production,
    // The identity provider returns from another site, so a strict cookie would be missing.
    sameSite: "lax",
    path: "/api/sso",
    maxAge: 600000,
  };
  async function start(req, res) {
    for (const [key, entry] of pending)
      if (entry.until < Date.now()) pending.delete(key);
    if (pending.size > 5000) return res.redirect("/#sso/busy");
    try {
      const config = await configuration();
      const verifier = oidc.randomPKCECodeVerifier(),
        state = oidc.randomState(),
        nonce = oidc.randomNonce(),
        key = randomUUID();
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: redirect,
        scope: process.env.OIDC_SCOPE || "openid email profile",
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: "S256",
        state,
        nonce,
      });
      pending.set(key, { verifier, state, nonce, until: Date.now() + 600000 });
      res.cookie("sso", key, cookie);
      return res.redirect(url.href);
    } catch (e) {
      console.error("Single sign-on could not start:", e.message);
      return res.redirect("/#sso/unavailable");
    }
  }
  async function callback(req, res) {
    const key = req.headers.cookie?.match(/(?:^|; *)sso=([a-f0-9-]+)/)?.[1];
    const entry = pending.get(key);
    pending.delete(key);
    res.clearCookie("sso", { ...cookie, maxAge: undefined });
    if (!entry || entry.until < Date.now()) return res.redirect("/#sso/expired");
    let claims;
    try {
      const config = await configuration();
      const current = new URL(req.originalUrl, site);
      const tokens = await oidc.authorizationCodeGrant(config, current, {
        pkceCodeVerifier: entry.verifier,
        expectedState: entry.state,
        expectedNonce: entry.nonce,
        idTokenExpected: true,
      });
      claims = tokens.claims();
      if (!OIDC_ID_CLAIM && !claims.email && config.serverMetadata().userinfo_endpoint)
        claims = {
          ...claims,
          ...(await oidc.fetchUserInfo(config, tokens.access_token, claims.sub)),
        };
    } catch (e) {
      console.error("Single sign-on was rejected:", e.message);
      return res.redirect("/#sso/rejected");
    }
    // Some providers let users edit their email, so an unverified one is never trusted by default.
    const email =
      claims.email_verified === true || process.env.OIDC_TRUST_EMAIL === "true"
        ? String(claims.email || "")
            .trim()
            .toLowerCase()
        : "";
    const id = resolve(
      OIDC_ID_CLAIM
        ? { id: String(claims[OIDC_ID_CLAIM] ?? "").trim().toUpperCase() }
        : { email },
    );
    if (!id) return res.redirect("/#sso/unknown");
    const result = signIn(id, req, res);
    if (result.error === "blocked") return res.redirect("/#sso/blocked");
    if (result.error) return res.redirect("/#sso/unknown");
    if (!result.ticket) return res.redirect("/");
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(result.ticket))
      return res.redirect("/#sso/rejected");
    return res.redirect("/#code/" + encodeURIComponent(result.ticket));
  }
  return { start, callback };
}

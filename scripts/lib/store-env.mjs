/**
 * The Chrome Web Store listing and sign-in, from the environment, as
 * publish-cws.mjs reads them: CWS_PUBLISHER_ID, CWS_EXTENSION_ID, and either
 * CWS_ACCESS_TOKEN (a service account, via google-github-actions/auth) or
 * CWS_CLIENT_ID / CWS_CLIENT_SECRET / CWS_REFRESH_TOKEN.
 */
import { exchangeRefreshToken } from "./cws.mjs";

export function storeConfig(env) {
  const publisherId = env.CWS_PUBLISHER_ID;
  const itemId = env.CWS_EXTENSION_ID;
  const haveRefresh =
    env.CWS_CLIENT_ID && env.CWS_CLIENT_SECRET && env.CWS_REFRESH_TOKEN;
  const missing = [
    !publisherId && "CWS_PUBLISHER_ID",
    !itemId && "CWS_EXTENSION_ID",
    !(env.CWS_ACCESS_TOKEN || haveRefresh) &&
      "a sign-in (service account, or CWS_CLIENT_ID/SECRET/REFRESH_TOKEN)",
  ].filter(Boolean);
  return {
    configured: missing.length === 0,
    missing,
    publisherId,
    itemId,
    token: (fetchImpl) =>
      env.CWS_ACCESS_TOKEN
        ? Promise.resolve(env.CWS_ACCESS_TOKEN)
        : exchangeRefreshToken(
            {
              clientId: env.CWS_CLIENT_ID,
              clientSecret: env.CWS_CLIENT_SECRET,
              refreshToken: env.CWS_REFRESH_TOKEN,
            },
            fetchImpl,
          ),
  };
}

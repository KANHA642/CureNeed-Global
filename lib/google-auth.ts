import { createRemoteJWKSet, jwtVerify } from "jose";

const googleKeys = createRemoteJWKSet(
    new URL("https://www.googleapis.com/oauth2/v3/certs")
);

export async function verifyGoogleToken(
    token: string,
    clientId: string,
    expectedNonce: string
) {
    if (!clientId || !expectedNonce) {
        throw new Error("Google login is not configured.");
    }

    if (typeof token !== "string" || token.length > 20000) {
        throw new Error("Invalid Google login token.");
    }

    const { payload } = await jwtVerify(token, googleKeys, {
        algorithms: ["RS256"],
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        audience: clientId,
        requiredClaims: ["sub", "exp", "iat", "email", "nonce"],
    });

    if (
        !payload.sub ||
        typeof payload.email !== "string" ||
        payload.email_verified !== true ||
        payload.nonce !== expectedNonce
    ) {
        throw new Error("Google login verification failed.");
    }

    return {
        googleId: payload.sub,
        email: payload.email,
        name:
            typeof payload.name === "string"
                ? payload.name
                : payload.email,
    };
}
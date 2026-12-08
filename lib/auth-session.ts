import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "cureneed_session";
export const SESSION_MAX_AGE = 60 * 60 * 24;

function secretKey(secret: string) {
    if (!/^[a-f0-9]{64}$/i.test(secret)) {
        throw new Error("AUTH_SESSION_SECRET must be a 64-character hex key.");
    }

    return Uint8Array.from(
        secret.match(/.{2}/g)!,
        (byte) => parseInt(byte, 16)
    );
}

export async function createSessionToken(
    userId: string,
    secret: string
) {
    if (!userId) {
        throw new Error("User ID is required.");
    }

    return new SignJWT({})
        .setProtectedHeader({ alg: "HS256", typ: "JWT" })
        .setSubject(userId)
        .setIssuer("cureneed-global")
        .setAudience("cureneed-customer")
        .setJti(crypto.randomUUID())
        .setIssuedAt()
        .setExpirationTime("24h")
        .sign(secretKey(secret));
}

export async function verifySessionToken(
    token: string,
    secret: string
): Promise<string | null> {
    const key = secretKey(secret);

    try {
        const { payload } = await jwtVerify(token, key, {
            algorithms: ["HS256"],
            typ: "JWT",
            issuer: "cureneed-global",
            audience: "cureneed-customer",
            requiredClaims: ["sub", "iat", "exp", "jti"],
            maxTokenAge: "24h",
        });

        return payload.sub || null;
    } catch {
        return null;
    }
}
import { limitNetwork } from '@/lib/rate-limit';
import { readBytes } from '@/lib/request-body';
import { fail } from '@/lib/server';
import { env } from "cloudflare:workers";
import { SignJWT } from "jose";

type AuthEnv = {
    GOOGLE_CLIENT_ID?: string;
    AUTH_SESSION_SECRET?: string;
    APP_ORIGIN?: string;
};

export async function POST(request: Request) {
    const config = env as unknown as AuthEnv;
    const clientId = config.GOOGLE_CLIENT_ID;
    const secret = config.AUTH_SESSION_SECRET;
    const origin = config.APP_ORIGIN;

    if (
        !clientId ||
        !origin ||
        !secret ||
        !/^[a-f0-9]{64}$/i.test(secret)
    ) {
        return Response.json(
            { error: "Login configuration is incomplete." },
            { status: 503 }
        );
    }

    if (request.headers.get("origin") !== origin) {
        return Response.json(
            { error: "Invalid request origin." },
            { status: 403 }
        );
    }

    try {
        await limitNetwork(request, 'CHALLENGE');
        await readBytes(request, 32 * 1024);
    } catch (error) {
        return fail(error);
    }

    const nonce = crypto.randomUUID();

    const challenge = await new SignJWT({ nonce })
        .setProtectedHeader({ alg: "HS256", typ: "JWT" })
        .setIssuer("cureneed-global")
        .setAudience("cureneed-google-challenge")
        .setIssuedAt()
        .setExpirationTime("10m")
        .sign(new TextEncoder().encode(secret));

    const secure = new URL(origin).protocol === "https:";

    const cookie = [
        `cureneed_google_challenge=${challenge}`,
        "HttpOnly",
        "SameSite=Lax",
        "Path=/api/auth",
        "Max-Age=600",
        ...(secure ? ["Secure"] : []),
    ].join("; ");

    return Response.json(
        { clientId, nonce },
        {
            headers: {
                "Set-Cookie": cookie,
                "Cache-Control": "no-store",
            },
        }
    );
}
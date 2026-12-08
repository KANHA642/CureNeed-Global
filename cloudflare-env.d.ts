declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    PAYMENTS_ENABLED?: string;
    BUCKET?: R2Bucket;
  }
}

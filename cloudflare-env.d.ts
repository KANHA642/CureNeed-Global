type WorkerRateBindings = import('./lib/rate-policies').RateBindings;
declare namespace Cloudflare {
  interface Env extends WorkerRateBindings {
    ENQUIRY_SPAM_PROTECTION_ENABLED?: string;
    RATE_LIMIT_ENABLED?: string;
    RATE_LIMIT_TRUST_CF?: string;
    RATE_LIMIT_HMAC_SECRET?: string;
    OWNER_EMAIL?: string;
    ACADEMIC_DEMO?: string;
    DB?: D1Database;
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    PAYMENTS_ENABLED?: string;
    BUCKET?: R2Bucket;
  }
}

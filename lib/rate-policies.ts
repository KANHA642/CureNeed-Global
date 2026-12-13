// Stable namespace IDs must stay distinct even when two limits match.
export const policies = {
  CATALOG: [4101, 120],
  CHALLENGE: [4102, 10],
  EXCHANGE: [4103, 15],
  DASHBOARD: [4104, 90],
  CRM: [4105, 90],
  SEARCH: [4106, 30],
  PROFILE: [4107, 6],
  ENQUIRY: [4108, 4],
  DECISION: [4109, 6],
  LESSONS: [4110, 60],
  ENROLL: [4111, 10],
  PROGRESS: [4112, 45],
  TICKET: [4113, 3],
  SUPPORT: [4114, 20],
  ADMIN_SUPPORT: [4115, 45],
  ADMIN: [4116, 30],
  SENSITIVE: [4117, 6],
  UPLOAD: [4118, 4],
  DOWNLOAD: [4119, 60],
  CHECKOUT: [4120, 10],
} as const;

export type Policy = keyof typeof policies;
export type RateBindings = Partial<Record<`RL_${Policy}`, RateLimit>>;

export const ratelimits = Object.entries(policies).map(([policy, [id, limit]]) => ({
  name: 'RL_' + policy,
  namespace_id: String(id),
  simple: { limit, period: 60 as const },
}));

// Only the Vite dev server may substitute the network identity. A build always
// emits false, including when the invoking shell sets NODE_ENV=development.
export function networkDefines({command, isPreview}: {command: 'serve' | 'build'; isPreview?: boolean}) {
  return { __CURENEED_DEV_SERVER__: JSON.stringify(command === 'serve' && !isPreview) };
}

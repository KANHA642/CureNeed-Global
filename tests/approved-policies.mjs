// Owner-approved contract. Keep expectations independent of the Worker source.
export const approved = {
  CATALOG: 120, CHALLENGE: 10, EXCHANGE: 15, DASHBOARD: 90, CRM: 90,
  SEARCH: 30, PROFILE: 6, ENQUIRY: 4, DECISION: 6, LESSONS: 60,
  ENROLL: 10, PROGRESS: 45, TICKET: 3, SUPPORT: 20, ADMIN_SUPPORT: 45,
  ADMIN: 30, SENSITIVE: 6, UPLOAD: 4, DOWNLOAD: 60, CHECKOUT: 10,
};

export const expectedBindings = Object.entries(approved).map(([name, limit], index) => ({
  name: 'RL_' + name, namespace_id: String(4101 + index), simple: {limit, period: 60},
}));

export const actions = {
  profile: ['PROFILE'], request: ['ENQUIRY'], quoteDecision: ['DECISION'],
  lessons: ['LESSONS'], enroll: ['ENROLL'], progress: ['PROGRESS'], ticket: ['TICKET'],
  reply: ['SUPPORT'], ticketStatus: ['SUPPORT'],
  quote: ['ADMIN'], reviewRequest: ['ADMIN'], project: ['ADMIN'], milestone: ['ADMIN'],
  milestoneStatus: ['ADMIN'], service: ['ADMIN'], course: ['ADMIN'], lesson: ['ADMIN'],
  starterCourse: ['ADMIN'], recordPayment: ['ADMIN','SENSITIVE'], userRole: ['ADMIN','SENSITIVE'],
};

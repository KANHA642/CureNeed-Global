export const serviceGroups = [
  {
    "name": "Research & Insights",
    "slug": "research",
    "label": "Understand your market",
    "description": "Evidence that turns uncertainty into a clear next move."
  },
  {
    "name": "Branding & Design",
    "slug": "design",
    "label": "Build your brand",
    "description": "Distinct identities and thoughtful digital experiences."
  },
  {
    "name": "CRM & Automation",
    "slug": "automation",
    "label": "Automate your business",
    "description": "Connected systems that give your team room to grow."
  },
  {
    "name": "Web & Support",
    "slug": "web",
    "label": "Launch your website",
    "description": "Digital experiences built to work beautifully."
  }
] as const;
export const featuredServices = [
  {
    "id": "market-research",
    "title": "Market & business research",
    "category": "Research & Insights",
    "tagline": "Find clarity before your next big decision.",
    "description": "Understand your market, competitors and opportunities through structured desk research and a clear evidence trail.",
    "deliverables": [
      "Market landscape and audience segments",
      "Competitor comparison and positioning",
      "Source-linked findings and recommendations"
    ],
    "preview": "Decision brief \u00b7 Research report \u00b7 Evidence register",
    "scopeNote": "A defined market, geography and business question. Paid datasets and fieldwork are scoped separately.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "customer-research",
    "title": "Customer research & feedback",
    "category": "Research & Insights",
    "tagline": "Listen closely. Build with confidence.",
    "description": "Turn customer feedback into priorities with remote interviews, surveys and practical analysis.",
    "deliverables": [
      "Research plan and interview or survey guide",
      "Feedback themes and opportunity mapping",
      "Prioritised improvement report"
    ],
    "preview": "Research plan \u00b7 Insight themes \u00b7 Action roadmap",
    "scopeNote": "Participant recruitment, incentives, languages and sample size are agreed in your quotation.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "analytics",
    "title": "Business analytics & dashboards",
    "category": "Research & Insights",
    "tagline": "Make your numbers useful.",
    "description": "Bring sales, lead and operational data into a dashboard your team can use to make decisions.",
    "deliverables": [
      "KPI definitions and data-source mapping",
      "Dashboard and reporting views",
      "Refresh instructions and team handover"
    ],
    "preview": "KPI dictionary \u00b7 Dashboard \u00b7 Reporting guide",
    "scopeNote": "Data access, quality and reporting tools are assessed before committing to integrations.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "brand-identity",
    "title": "Graphic design & brand identity",
    "category": "Branding & Design",
    "tagline": "A brand that feels unmistakably yours.",
    "description": "Build a coherent visual identity, from your logo and typography to the everyday materials your team shares.",
    "deliverables": [
      "Visual direction and identity concepts",
      "Logo, colour and typography system",
      "Brand guidelines and agreed collateral"
    ],
    "preview": "Identity kit \u00b7 Brand guidelines \u00b7 Export files",
    "scopeNote": "The number of concepts, revision rounds and collateral formats is confirmed before work starts.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "ui-ux",
    "title": "UI/UX design & prototyping",
    "category": "Branding & Design",
    "tagline": "Make every interaction feel considered.",
    "description": "Shape intuitive websites and applications with thoughtful user flows, clear screens and clickable prototypes.",
    "deliverables": [
      "User journeys and wireframes",
      "Responsive interface designs",
      "Clickable prototype and developer handover"
    ],
    "preview": "User flows \u00b7 Design system \u00b7 Prototype",
    "scopeNote": "Screen count, device sizes, research depth and usability testing are scoped together.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "pitch-deck",
    "title": "Pitch decks & company profiles",
    "category": "Branding & Design",
    "tagline": "Give your story a clear direction.",
    "description": "Turn business information into a compelling presentation, company profile, proposal or brochure.",
    "deliverables": [
      "Content structure and narrative",
      "Presentation or document design",
      "Editable source and presentation-ready exports"
    ],
    "preview": "Pitch deck \u00b7 Company profile \u00b7 Editable assets",
    "scopeNote": "Slide or page counts and content-writing needs are agreed first. Funding outcomes are not guaranteed.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "crm",
    "title": "CRM setup & implementation",
    "category": "CRM & Automation",
    "tagline": "Give every customer a clear next step.",
    "description": "Set up a CRM that matches your sales process, with organised pipelines, useful fields and clear ownership.",
    "deliverables": [
      "Sales pipeline and lifecycle configuration",
      "Forms, fields and reporting setup",
      "Access roles and operating guide"
    ],
    "preview": "Configured CRM \u00b7 Pipeline map \u00b7 Team guide",
    "scopeNote": "Tool selection and third-party licence costs are discussed before setup.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "automation",
    "title": "Business workflow automation",
    "category": "CRM & Automation",
    "tagline": "Less repetitive work. More meaningful progress.",
    "description": "Connect everyday systems with practical automations, clear error handling and human approval where it matters.",
    "deliverables": [
      "Workflow mapping and automation design",
      "Agreed integrations and trigger rules",
      "Testing, failure handling and handover"
    ],
    "preview": "Workflow map \u00b7 Automations \u00b7 Runbook",
    "scopeNote": "Integration access, vendor limits and sensitive actions are reviewed during scoping.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "crm-migration",
    "title": "CRM data migration & training",
    "category": "CRM & Automation",
    "tagline": "Move your data. Bring your team with you.",
    "description": "Clean and map customer records, rehearse the migration and help your team work confidently in the new system.",
    "deliverables": [
      "Data audit, field mapping and cleaning rules",
      "Test import and migration reconciliation",
      "Remote training and recorded handover where agreed"
    ],
    "preview": "Mapping workbook \u00b7 Migration report \u00b7 Training kit",
    "scopeNote": "Volume, formats, duplicates and rollback requirements determine the migration plan.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "support-setup",
    "title": "Customer support setup",
    "category": "CRM & Automation",
    "tagline": "Make getting help feel effortless.",
    "description": "Organise customer support with a ticketing workflow, useful help content and clear responsibilities.",
    "deliverables": [
      "Ticket categories, routing and escalation rules",
      "FAQ or help-centre structure",
      "Live chat setup and support team guide"
    ],
    "preview": "Support workspace \u00b7 Help content \u00b7 Service workflow",
    "scopeNote": "Response targets, staffing and software subscriptions are agreed separately; this is system setup.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "website",
    "title": "Website design & development",
    "category": "Web & Support",
    "tagline": "Your business, beautifully connected.",
    "description": "Create a responsive website with clear service information, accessible navigation and purposeful conversion flows.",
    "deliverables": [
      "Content structure and responsive interface",
      "Agreed pages, forms and integrations",
      "Launch checks and editing handover"
    ],
    "preview": "Responsive website \u00b7 Launch checklist \u00b7 Editing guide",
    "scopeNote": "Page count, hosting, content, integrations and ongoing maintenance are defined in the proposal.",
    "active": 1,
    "hidden": false,
    "engagement": "Project-based"
  },
  {
    "id": "maintenance",
    "title": "Website maintenance & support",
    "category": "Web & Support",
    "tagline": "Keep your website ready for what\u2019s next.",
    "description": "Plan ongoing content updates, fixes, backups and performance reviews with clear priorities and reporting.",
    "deliverables": [
      "Agreed updates and issue resolution",
      "Backup and restoration arrangements",
      "Performance review and maintenance report"
    ],
    "preview": "Care plan \u00b7 Update log \u00b7 Monthly report",
    "scopeNote": "Monthly scope, support hours, exclusions and cancellation terms are confirmed before subscription.",
    "active": 1,
    "hidden": false,
    "engagement": "Monthly care"
  }
];
export type ServiceDetail = typeof featuredServices[number];
const legacyCatalog=[
 ['website','Website development','Technology','Responsive websites with clear content, accessible navigation and a strong brand presence.'],
 ['web-app','Web applications','Technology','Customer portals, business tools and connected workflows built around your users.'],
 ['software','Software development','Technology','Purpose-built software for the way your organisation works.'],
 ['saas','SaaS solutions','Technology','Subscription product planning, interfaces and application development.'],
 ['ai','AI & automation','Technology','Practical automation opportunities with human oversight and measurable goals.'],
 ['marketing','Digital marketing','Business','Campaign planning, content strategy and digital presence development.'],
 ['consulting','Business consulting','Business','Define priorities, improve processes and plan your next stage of growth.'],
 ['automation','Business automation','Business','Reduce repetitive work and connect everyday business processes.'],
 ['it','IT consulting','Business','Technology planning and implementation guidance for your organisation.'],
 ['training','Online training','Education','Flexible learning programmes focused on applied knowledge.'],
 ['courses','Technical courses','Education','Structured learning in development and digital technologies.'],
 ['skills','Professional skill development','Education','Communication, problem-solving and skills for modern teams.']
].map(([id,title,category,description])=>({id,title,category,description,active:1}));

export const serviceCatalog = [...featuredServices, ...legacyCatalog.filter(s => !featuredServices.some(n => n.id === s.id)).map(s => ({ ...s, hidden: true }))];
export const serviceCategories = [...serviceGroups.map(g => g.name), "Technology", "Business", "Education"];

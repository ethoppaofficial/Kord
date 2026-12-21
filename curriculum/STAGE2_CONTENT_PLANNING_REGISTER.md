# Kord Stage 2: Complete Content Planning Register

> Authoritative baseline: **7 categories · 14 approved flagship skills · 14 active courses · 92 phases · 184 lessons**
> Source structure: `supabase/proposals/20261221_pdf_92p_184l_curriculum_alignment.sql` (zero deletions; `active-listening-diagnostic-inquiry` preserved as archived).
> Machine-readable register: `curriculum/stage2_register.json`.

## 1. Portfolio Summary Totals

| Metric | Count | Notes |
|---|---:|---|
| Categories | 7 | Official catalogue hierarchy |
| Approved active skills | 14 | Active Listening shares Communication & Public Speaking |
| Active courses | 14 | 4 courses (8p/16l) + 10 courses (6p/12l) |
| Phases | 92 | 30 mid-course phase challenges + 14 capstones |
| Lessons | 184 | 2 lessons per phase; 4–5 measurable objectives each |
| Foundational KCs (20 Q / 6m 40s) | 39 | Min bank: 40 unique Q each |
| Intermediate KCs (30 Q / 10m 00s) | 99 | Min bank: 60 unique Q each |
| Advanced KCs (40 Q / 13m 20s) | 46 | Min bank: 80 unique Q each |
| Planned lesson KC bank questions | 11,180 | Plus 1,400 across 14 × 50-Q course exams |
| Grand total question bank planned | 12,580 | Zero duplicates; server-side key withholding |
| Level 1 Guided Practice | 38 | In-lesson practice; no admin marking queue |
| Level 2 Independent Practice | 98 | Optional/non-blocking submission |
| Level 3 Required Assignments | 48 | Formal submission + admin approval unlock gate |
| Video slots: recommended | 92 | `pending_verification` (zero invented IDs) |
| Video slots: optional | 75 | `pending_verification` (zero invented IDs) |
| Video slots: not needed | 17 | Capstone/assembly lessons |

## 2. Batch Execution Plan (Stages 3–6)

| Batch | Courses | Lessons |
|---:|---|---:|
| Batch 1 | `communication-and-public-speaking`, `creative-writing-foundations` | 28 |
| Batch 2 | `technical-writing-documentation` | 12 |
| Batch 3 | `entrepreneurship-foundations`, `business-planning-operating-models` | 24 |
| Batch 4 | `digital-marketing-foundations`, `social-media-community-growth` | 28 |
| Batch 5 | `graphic-design-foundations`, `ui-ux-digital-product-design` | 28 |
| Batch 6 | `web-development-and-git`, `frontend-development-foundations`, `data-analysis-ai-machine-learning` | 40 |
| Batch 7 | `cv-interviews-and-portfolio`, `freelancing-clients-and-personal-finance` | 24 |

## 3. Course-by-Course Register (14 Courses · 92 Phases · 184 Lessons)

### Communication and Public Speaking (`communication-and-public-speaking`)
- **Category / Primary Skill:** Communication & Interpersonal → Public Speaking (`public-speaking`)
- **Structure:** 8 phases, 16 lessons · **Batch:** 1
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `ba985c5c-53ee-5cf3-d4ce-22ac6695f7a4`, currently 3 Q → target 100 Q)
- **Scope Note:** Shared flagship course serving both Public Speaking (primary) and Active Listening (secondary). Archived standalone active-listening-diagnostic-inquiry course remains archived with zero deletion.

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | The communication process and its elements | 5 | foundational (20/40) | L1 | rich_text | 2d | Model A | recommended |
| 1.2 | Purpose, audience and communication context | 5 | foundational (20/40) | L2 | rich_text | 3d | Model B | optional |
| 2.1 | Active listening techniques | 5 | foundational (20/40) | L3 **REQ** | rich_text, document | 4d | Model B | recommended |
| 2.2 | Questioning, feedback and conversational repair | 5 | intermediate (30/60) | L2 | rich_text | 3d | Model B | recommended |
| P2⚡ | *Phase Challenge:* Conversation Analysis & Active Listening Response Plan | — | — | **Challenge** (Phase) | rich_text, document | 7d | — | — |
| 3.1 | Voice, language and message clarity | 5 | foundational (20/40) | L1 | rich_text, audio_video | 2d | Model A | recommended |
| 3.2 | Body language and non-verbal signals | 5 | intermediate (30/60) | L2 | rich_text | 3d | Model A | recommended |
| 4.1 | Audience analysis and speech purpose | 5 | intermediate (30/60) | L2 | rich_text, document | 3d | Model C | optional |
| 4.2 | Speech openings, structure and conclusions | 5 | intermediate (30/60) | L3 **REQ** | rich_text, document | 5d | Model C | recommended |
| P4⚡ | *Phase Challenge:* Complete Speech Blueprint & Annotated Outline | — | — | **Challenge** (Phase) | rich_text, document | 7d | — | — |
| 5.1 | Vocal delivery and stage presence | 5 | intermediate (30/60) | L2 | audio_video, rich_text | 4d | Model A | recommended |
| 5.2 | Visual aids and presentation technology | 5 | intermediate (30/60) | L3 **REQ** | document, image_design | 5d | Artefact | recommended |
| P5⚡ | *Phase Challenge:* Visual Slide Deck & Delivery Cues Package | — | — | **Challenge** (Phase) | document, image_design, audio_video | 10d | — | — |
| 6.1 | Ethos, pathos, logos and evidence | 5 | intermediate (30/60) | L2 | rich_text | 4d | Model B | recommended |
| 6.2 | Storytelling, engagement and audience interaction | 5 | intermediate (30/60) | L1 | rich_text | 2d | Model C | recommended |
| 7.1 | Managing questions, objections and difficult conversations | 5 | advanced (40/80) | L3 **REQ** | rich_text, audio_video | 5d | Model B | recommended |
| 7.2 | Meetings, interviews, briefings and collaborative discussions | 5 | intermediate (30/60) | L1 | rich_text | 2d | Model A | optional |
| P7⚡ | *Phase Challenge:* High-Stakes Q&A and Difficult Conversation Simulation | — | — | **Challenge** (Phase) | rich_text, audio_video | 10d | — | — |
| 8.1 | Rehearsal, self-assessment and feedback | 5 | intermediate (30/60) | L2 | rich_text, document | 4d | Model A | optional |
| 8.2 | Final public-speaking presentation | 4 | advanced (40/80) | L3 **REQ** | audio_video, rich_text, document | 14d | Model C | not_needed |
| P8⚡ | *Phase Challenge:* Capstone: Recorded Public-Speaking Presentation & Evaluation Dossier | — | — | **Challenge** (Capstone) | audio_video, rich_text, document | 21d | — | — |

### Creative Writing: Scene, Character & Narrative (`creative-writing-foundations`)
- **Category / Primary Skill:** Writing & Content Creation → Creative Writing (`creative-writing`)
- **Structure:** 6 phases, 12 lessons · **Batch:** 1
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `9c6869d6-13fd-09d1-6180-8b556c7dcb2a`, currently 5 Q → target 100 Q)

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Forms, genres and the writer’s purpose | 4 | foundational (20/40) | L1 | rich_text | 2d | Model A | optional |
| 1.2 | Idea generation and observation | 4 | foundational (20/40) | L2 | rich_text | 3d | Model C | optional |
| 2.1 | Character goals, motivation and conflict | 4 | foundational (20/40) | L2 | rich_text | 3d | Model C | recommended |
| 2.2 | Narrative voice and point of view | 4 | intermediate (30/60) | L3 **REQ** | rich_text | 5d | Model B | recommended |
| P2⚡ | *Phase Challenge:* Character Dossier & Point-of-View Opening Page | — | — | **Challenge** (Phase) | rich_text | 7d | — | — |
| 3.1 | Setting, atmosphere and world detail | 4 | foundational (20/40) | L1 | rich_text | 2d | Model A | optional |
| 3.2 | Scene design, beats and dramatic movement | 4 | intermediate (30/60) | L3 **REQ** | rich_text | 5d | Model B | recommended |
| 4.1 | Plot, causality and story structure | 4 | intermediate (30/60) | L2 | rich_text | 4d | Model C | recommended |
| 4.2 | Conflict, pacing and suspense | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model A | optional |
| P4⚡ | *Phase Challenge:* Full Story Outline & Tension Escalation Map | — | — | **Challenge** (Phase) | rich_text, document | 7d | — | — |
| 5.1 | Dialogue, subtext and character voice | 4 | intermediate (30/60) | L2 | rich_text | 4d | Model B | recommended |
| 5.2 | Diction, imagery, rhythm and sentence craft | 4 | intermediate (30/60) | L1 | rich_text | 2d | Model A | optional |
| 6.1 | Drafting, revision and constructive critique | 4 | intermediate (30/60) | L2 | rich_text | 4d | Model A | optional |
| 6.2 | Final short story or creative portfolio | 3 | advanced (40/80) | L3 **REQ** | rich_text, document | 14d | Model C | not_needed |
| P6⚡ | *Phase Challenge:* Capstone: Revised Short Story & Editorial Rationale | — | — | **Challenge** (Capstone) | rich_text, document | 21d | — | — |

### Technical Writing & Product Documentation (`technical-writing-documentation`)
- **Category / Primary Skill:** Writing & Content Creation → Technical Writing (`technical-writing`)
- **Structure:** 6 phases, 12 lessons · **Batch:** 2
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `44eab085-12b9-bee2-1602-7331d7901b5c`, currently 5 Q → target 100 Q)

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Technical writing genres and use cases | 4 | foundational (20/40) | L1 | rich_text | 2d | Model A | optional |
| 1.2 | Audience, task and information needs | 4 | foundational (20/40) | L2 | rich_text | 3d | Model B | optional |
| 2.1 | Source research, verification and technical interviews | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model C | optional |
| 2.2 | Document structure, information hierarchy and navigation | 4 | intermediate (30/60) | L2 | rich_text, document | 4d | Model B | recommended |
| P2⚡ | *Phase Challenge:* Product Documentation Information Architecture Plan | — | — | **Challenge** (Phase) | rich_text, document | 7d | — | — |
| 3.1 | Concept explanations and terminology | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model B | optional |
| 3.2 | Procedures, warnings and troubleshooting steps | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 5d | Model B | recommended |
| 4.1 | Tables, diagrams and annotated screenshots | 4 | intermediate (30/60) | L1 | rich_text, document | 2d | Model A | recommended |
| 4.2 | Markdown, style guides and documentation tools | 4 | intermediate (30/60) | L2 | rich_text, code_project | 3d | Model A | optional |
| P4⚡ | *Phase Challenge:* Illustrated Procedure Guide in Markdown | — | — | **Challenge** (Phase) | rich_text, document, code_project | 10d | — | — |
| 5.1 | API, installation and configuration documentation | 4 | advanced (40/80) | L3 **REQ** | rich_text, code_project, document | 6d | Model B | recommended |
| 5.2 | User guides, FAQs and release notes | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model A | optional |
| 6.1 | Technical review, usability testing and maintenance | 4 | advanced (40/80) | L2 | rich_text, document | 4d | Model A | optional |
| 6.2 | Final documentation set | 3 | advanced (40/80) | L3 **REQ** | document, code_project, repo_link, rich_text | 14d | Model C | not_needed |
| P6⚡ | *Phase Challenge:* Capstone: Complete Product Documentation Package | — | — | **Challenge** (Capstone) | document, code_project, repo_link | 21d | — | — |

### Entrepreneurship: Problem Discovery & Lean Ventures (`entrepreneurship-foundations`)
- **Category / Primary Skill:** Entrepreneurship & Business → Entrepreneurship (`entrepreneurship`)
- **Structure:** 6 phases, 12 lessons · **Batch:** 3
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `4fa40dbb-c68c-e8eb-8646-0004e15bed46`, currently 5 Q → target 100 Q)

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Entrepreneurship, value creation and venture types | 4 | foundational (20/40) | L1 | rich_text | 2d | Model A | optional |
| 1.2 | Opportunity recognition and problem framing | 4 | foundational (20/40) | L2 | rich_text | 3d | Model C | recommended |
| 2.1 | Customer segments and problem hypotheses | 4 | foundational (20/40) | L2 | rich_text | 3d | Model C | optional |
| 2.2 | Interviews, observation and evidence quality | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 5d | Model C | recommended |
| P2⚡ | *Phase Challenge:* Customer Discovery Evidence Dossier | — | — | **Challenge** (Phase) | rich_text, document | 10d | — | — |
| 3.1 | Value proposition design | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model C | recommended |
| 3.2 | Solution concepts and prioritisation | 4 | intermediate (30/60) | L1 | rich_text | 2d | Model A | optional |
| 4.1 | Business model patterns and revenue logic | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 5d | Model C | recommended |
| 4.2 | Competitor analysis and market testing | 4 | intermediate (30/60) | L2 | rich_text | 4d | Model C | optional |
| P4⚡ | *Phase Challenge:* Lean Business Model & Demand-Test Plan | — | — | **Challenge** (Phase) | rich_text, document | 10d | — | — |
| 5.1 | Minimum viable products and experiment design | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model C | recommended |
| 5.2 | Metrics, unit economics and operational basics | 4 | advanced (40/80) | L3 **REQ** | rich_text, document | 5d | Model C | recommended |
| 6.1 | Go-to-market, risk and execution roadmap | 4 | intermediate (30/60) | L1 | rich_text | 2d | Model C | optional |
| 6.2 | Final validated venture proposal and pitch | 3 | advanced (40/80) | L3 **REQ** | document, rich_text, audio_video | 14d | Model C | not_needed |
| P6⚡ | *Phase Challenge:* Capstone: Validated Venture Proposal & Pitch | — | — | **Challenge** (Capstone) | document, audio_video, rich_text | 21d | — | — |

### Business Planning & Operating Models (`business-planning-operating-models`)
- **Category / Primary Skill:** Entrepreneurship & Business → Business Planning (`business-planning`)
- **Structure:** 6 phases, 12 lessons · **Batch:** 3
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `517c203c-616f-1262-95ca-73fba571713c`, currently 5 Q → target 100 Q)

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Business plan structure and decision purpose | 4 | foundational (20/40) | L1 | rich_text | 2d | Model A | optional |
| 1.2 | Business concept, objectives and assumptions | 4 | foundational (20/40) | L2 | rich_text | 3d | Model C | optional |
| 2.1 | Market segmentation and customer research | 4 | intermediate (30/60) | L2 | rich_text | 4d | Model C | recommended |
| 2.2 | Industry, competitor and positioning analysis | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model C | optional |
| P2⚡ | *Phase Challenge:* Market Sizing, Segmentation & Positioning Brief | — | — | **Challenge** (Phase) | rich_text, document | 7d | — | — |
| 3.1 | Value proposition and strategic choices | 4 | intermediate (30/60) | L1 | rich_text | 2d | Model C | optional |
| 3.2 | Business model and operating design | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 5d | Model C | recommended |
| 4.1 | Marketing strategy, channels and budget | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model B | optional |
| 4.2 | Sales process, pricing and customer retention | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model C | recommended |
| P4⚡ | *Phase Challenge:* Commercial Engine: Acquisition, Pricing & Retention Plan | — | — | **Challenge** (Phase) | rich_text, document | 10d | — | — |
| 5.1 | Operations, suppliers and capacity planning | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model C | optional |
| 5.2 | Team, compliance and risk management | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 5d | Model C | optional |
| 6.1 | Startup costs, cash flow and break-even | 4 | advanced (40/80) | L3 **REQ** | document, rich_text | 6d | Model C | recommended |
| 6.2 | Final integrated business plan | 3 | advanced (40/80) | L3 **REQ** | document, rich_text | 14d | Model C | not_needed |
| P6⚡ | *Phase Challenge:* Capstone: Living 12-Month Business Plan & Operating Model | — | — | **Challenge** (Capstone) | document, rich_text | 21d | — | — |

### Digital Marketing Foundations (`digital-marketing-foundations`)
- **Category / Primary Skill:** Digital Marketing & Social Media → Digital Marketing Fundamentals (`digital-marketing-fundamentals`)
- **Structure:** 8 phases, 16 lessons · **Batch:** 4
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `c0cdb4cc-ff7b-e9ae-8bec-4a3225a42bfc`, currently 3 Q → target 100 Q)
- **Scope Note:** Broad multi-channel digital marketing pathway (owned/paid/earned architecture, SEO, paid search/social ads, email lifecycle, CRO, attribution, ethics). Distinct from social-media-community-growth, which focuses on platform-native creative, community moderation, creator collaborations, and reputation/crisis handling.

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Digital channels, customer journeys and funnel models | 4 | foundational (20/40) | L1 | rich_text | 2d | Model B | optional |
| 1.2 | Marketing objectives, audiences and measurement | 4 | foundational (20/40) | L2 | rich_text | 3d | Model C | optional |
| 2.1 | Audience research, personas and intent | 4 | foundational (20/40) | L2 | rich_text | 3d | Model C | optional |
| 2.2 | Content pillars, messaging and editorial planning | 4 | intermediate (30/60) | L2 | rich_text, document | 4d | Model C | recommended |
| P2⚡ | *Phase Challenge:* Audience Persona, Search/Social Intent & Content Pillar Plan | — | — | **Challenge** (Phase) | rich_text, document | 7d | — | — |
| 3.1 | Keyword research and search intent | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model B | recommended |
| 3.2 | On-page SEO and technical discovery basics | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 5d | Model B | recommended |
| 4.1 | Paid search and social campaign structure | 4 | intermediate (30/60) | L2 | rich_text, document | 4d | Model C | recommended |
| 4.2 | Ad creative, landing pages and budget control | 4 | intermediate (30/60) | L2 | rich_text | 4d | Model C | optional |
| P4⚡ | *Phase Challenge:* Paid Campaign Blueprint & Landing-Page Alignment Mock | — | — | **Challenge** (Phase) | rich_text, document, image_design | 10d | — | — |
| 5.1 | Email marketing, segmentation and automation | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 5d | Model B | recommended |
| 5.2 | Landing pages, conversion optimisation and retention | 4 | intermediate (30/60) | L1 | rich_text | 2d | Model A | recommended |
| 6.1 | Analytics, attribution and reporting | 4 | advanced (40/80) | L2 | rich_text, document | 4d | Model A | recommended |
| 6.2 | Integrated digital campaign project | 4 | advanced (40/80) | L2 | rich_text, document | 4d | Model C | optional |
| 7.1 | Channel mix, consistency and resource allocation | 4 | intermediate (30/60) | L1 | rich_text | 2d | Model A | optional |
| 7.2 | Marketing ethics, privacy and brand trust | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model A | optional |
| 8.1 | Campaign brief and implementation plan | 3 | advanced (40/80) | L2 | rich_text, document | 5d | Model C | not_needed |
| 8.2 | Final campaign report and optimisation recommendations | 3 | advanced (40/80) | L3 **REQ** | document, rich_text | 14d | Model C | not_needed |
| P8⚡ | *Phase Challenge:* Capstone: Integrated Multi-Channel Campaign Plan & Performance Review | — | — | **Challenge** (Capstone) | document, rich_text | 21d | — | — |

### Social Media, Community & Brand Growth (`social-media-community-growth`)
- **Category / Primary Skill:** Digital Marketing & Social Media → Social Media Management (`social-media-management`)
- **Structure:** 6 phases, 12 lessons · **Batch:** 4
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `fb9ebf67-73aa-c9b3-cda5-e4c8149ad3c7`, currently 5 Q → target 100 Q)
- **Scope Note:** Dedicated Social Media Management pathway focusing on platform-native creative, short-form video accessibility, brand voice systems, community moderation, creator partnerships, and crisis response. Retains valid secondary skill link to digital-marketing-foundations without duplicating broad SEO/paid-search/email curriculum.

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Social platforms, formats and audience behaviour | 4 | foundational (20/40) | L1 | rich_text | 2d | Model B | optional |
| 1.2 | Social objectives, positioning and account audit | 4 | foundational (20/40) | L2 | rich_text, document | 3d | Model C | optional |
| 2.1 | Brand voice, visual consistency and messaging | 4 | foundational (20/40) | L2 | rich_text | 3d | Model C | recommended |
| 2.2 | Content pillars, calendars and production workflows | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 5d | Model C | recommended |
| P2⚡ | *Phase Challenge:* Brand Voice Guide & 4-Week Social Content System | — | — | **Challenge** (Phase) | rich_text, document, image_design | 7d | — | — |
| 3.1 | Writing captions, hooks and calls to action | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model B | recommended |
| 3.2 | Short-form video, visuals and accessibility | 4 | intermediate (30/60) | L3 **REQ** | rich_text, image_design, document | 5d | Model C | recommended |
| 4.1 | Community guidelines, moderation and response practice | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 5d | Model C | optional |
| 4.2 | Engagement, conversations and relationship building | 4 | intermediate (30/60) | L1 | rich_text | 2d | Model C | optional |
| P4⚡ | *Phase Challenge:* Community Guidelines & Moderation Response Playbook | — | — | **Challenge** (Phase) | rich_text, document | 7d | — | — |
| 5.1 | Organic growth, collaborations and creator partnerships | 4 | intermediate (30/60) | L2 | rich_text | 4d | Model C | optional |
| 5.2 | Social campaigns and paid amplification | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model C | optional |
| 6.1 | Social metrics, reporting and content experiments | 4 | advanced (40/80) | L2 | rich_text, document | 4d | Model A | recommended |
| 6.2 | Reputation monitoring and crisis communication | 4 | advanced (40/80) | L3 **REQ** | document, rich_text, image_design | 14d | Model C | not_needed |
| P6⚡ | *Phase Challenge:* Capstone: Social Growth, Analytics & Crisis-Ready Brand Pack | — | — | **Challenge** (Capstone) | document, rich_text, image_design | 21d | — | — |

### Graphic Design Foundations (`graphic-design-foundations`)
- **Category / Primary Skill:** Creative & Design → Graphic Design (`graphic-design`)
- **Structure:** 8 phases, 16 lessons · **Batch:** 5
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `14adf1a2-af0c-e71c-0e9f-0efcfb3a3b15`, currently 3 Q → target 100 Q)
- **Scope Note:** Visual communication, composition, typography, colour, layout/grids, brand identity, print preflight, and digital asset production. Distinct from ui-ux-digital-product-design, which centres on user research, IA, flows, wireframing, interaction states, design tokens, and usability testing.

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Purpose, audience and visual communication | 4 | foundational (20/40) | L1 | rich_text | 2d | Model B | optional |
| 1.2 | Composition, hierarchy and balance | 4 | foundational (20/40) | L2 | image_design, document | 3d | Model A | recommended |
| 2.1 | Typography, type anatomy and pairing | 4 | foundational (20/40) | L2 | image_design, document | 3d | Model A | recommended |
| 2.2 | Colour theory, palettes and accessibility | 4 | intermediate (30/60) | L2 | image_design, document | 3d | Model A | recommended |
| P2⚡ | *Phase Challenge:* Typographic Hierarchy & Accessible Colour System Sheet | — | — | **Challenge** (Phase) | image_design, document | 7d | — | — |
| 3.1 | Grids, spacing and responsive layout | 4 | intermediate (30/60) | L3 **REQ** | image_design, document | 5d | Artefact | recommended |
| 3.2 | Image selection, cropping and visual integrity | 4 | intermediate (30/60) | L1 | image_design, document, rich_text | 2d | Model A | optional |
| 4.1 | Vector, raster and layout workflows | 4 | intermediate (30/60) | L1 | rich_text | 2d | Model A | optional |
| 4.2 | Layers, assets, file formats and export settings | 4 | intermediate (30/60) | L2 | document, image_design, rich_text | 3d | Model A | optional |
| 5.1 | Logo systems, identity and brand guidelines | 4 | advanced (40/80) | L3 **REQ** | image_design, document | 6d | Artefact | recommended |
| 5.2 | Posters, social graphics and campaign collateral | 4 | intermediate (30/60) | L2 | image_design, document | 4d | Model A | optional |
| P5⚡ | *Phase Challenge:* Coordinated Mini Brand Identity & 3-Asset Campaign Kit | — | — | **Challenge** (Phase) | image_design, document | 10d | — | — |
| 6.1 | Design critique, iteration and accessibility review | 4 | intermediate (30/60) | L1 | image_design, rich_text | 2d | Model A | optional |
| 6.2 | Final visual communication portfolio | 3 | intermediate (30/60) | L2 | document, image_design | 4d | Model A | optional |
| 7.1 | Print specifications, preflight and production checks | 4 | advanced (40/80) | L2 | document, rich_text | 4d | Model A | recommended |
| 7.2 | Digital optimisation and asset handoff | 3 | intermediate (30/60) | L1 | document, image_design, rich_text | 2d | Model A | optional |
| 8.1 | Client briefs, scope, licensing and presentation | 3 | intermediate (30/60) | L2 | rich_text | 3d | Model A | optional |
| 8.2 | Final integrated brand and campaign design project | 3 | advanced (40/80) | L3 **REQ** | image_design, document, rich_text | 14d | Model C | not_needed |
| P8⚡ | *Phase Challenge:* Capstone: Integrated Brand & Campaign Design Portfolio | — | — | **Challenge** (Capstone) | image_design, document | 21d | — | — |

### UI/UX, Visual Thinking & Creative Systems (`ui-ux-digital-product-design`)
- **Category / Primary Skill:** Creative & Design → UI/UX Design (`ui-ux-design`)
- **Structure:** 6 phases, 12 lessons · **Batch:** 5
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `fb4ec98d-98b7-e83b-71ac-fc253db82c30`, currently 5 Q → target 100 Q)
- **Scope Note:** Dedicated digital product UX/UI pathway spanning human-centred discovery, research synthesis, information architecture, user flows/edge cases, wireframing, interaction states, component design systems/tokens, responsive accessibility, interactive prototyping, and usability testing.

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | UX, usability and interaction fundamentals | 4 | foundational (20/40) | L1 | rich_text | 2d | Model A | optional |
| 1.2 | Human-centred design process and problem framing | 4 | foundational (20/40) | L2 | rich_text | 3d | Model C | optional |
| 2.1 | Research methods, recruitment and ethics | 4 | intermediate (30/60) | L2 | rich_text, document | 4d | Model C | recommended |
| 2.2 | Personas, journeys and problem statements | 4 | intermediate (30/60) | L2 | image_design, document, rich_text | 4d | Model A | recommended |
| P2⚡ | *Phase Challenge:* User Research Plan, Journey Map & Problem Statements | — | — | **Challenge** (Phase) | rich_text, document, image_design | 7d | — | — |
| 3.1 | Content structure, navigation and taxonomies | 4 | intermediate (30/60) | L1 | rich_text, image_design | 2d | Model A | optional |
| 3.2 | Task flows, user flows and edge cases | 4 | intermediate (30/60) | L3 **REQ** | image_design, document | 5d | Artefact | recommended |
| 4.1 | Low-fidelity wireframes and layout decisions | 4 | intermediate (30/60) | L2 | image_design, document | 4d | Model A | recommended |
| 4.2 | Interaction patterns, states and feedback | 4 | intermediate (30/60) | L2 | document, image_design, rich_text | 4d | Model A | optional |
| P4⚡ | *Phase Challenge:* User Flow, Edge Cases & Wireframed Feature Set | — | — | **Challenge** (Phase) | image_design, document | 10d | — | — |
| 5.1 | Design systems, components and tokens | 4 | advanced (40/80) | L3 **REQ** | image_design, document | 6d | Artefact | recommended |
| 5.2 | Responsive design and accessibility | 4 | advanced (40/80) | L2 | image_design, document | 4d | Model A | recommended |
| 6.1 | Interactive prototyping and design handoff | 3 | advanced (40/80) | L2 | repo_link, image_design, document | 5d | Model A | recommended |
| 6.2 | Usability testing, findings and iteration | 4 | advanced (40/80) | L3 **REQ** | document, image_design, repo_link | 14d | Model C | not_needed |
| P6⚡ | *Phase Challenge:* Capstone: Prototyped Product Flow, Design System & Usability Report | — | — | **Challenge** (Capstone) | image_design, document, repo_link | 21d | — | — |

### Web Development, Git Version Control & Team Tools (`web-development-and-git`)
- **Category / Primary Skill:** Technology & Digital → Web Development (`web-development`)
- **Structure:** 6 phases, 12 lessons · **Batch:** 6
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `1ae9367d-03f1-bec6-d004-742aa7467bb9`, currently 6 Q → target 100 Q)
- **Scope Note:** Broad web development foundation pathway covering internet/HTTP, semantic HTML, responsive CSS, vanilla JS/DOM, Git branching/PR collaboration, REST APIs, and basic hosting/deployment. Distinct from frontend-development-foundations, which focuses on modern frontend architecture, component-driven apps, client routing/caching, automated testing, security patterns, and refactoring.

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Internet, HTTP, browsers and client-server architecture | 4 | foundational (20/40) | L1 | rich_text | 2d | Model A | recommended |
| 1.2 | Development environment, terminal and project structure | 4 | foundational (20/40) | L1 | rich_text, code_project | 2d | Model A | recommended |
| 2.1 | HTML document structure and semantic elements | 4 | foundational (20/40) | L2 | code_project, repo_link | 3d | Artefact | recommended |
| 2.2 | Forms, validation and accessible content | 4 | intermediate (30/60) | L2 | code_project, repo_link | 3d | Artefact | optional |
| 3.1 | Selectors, cascade, box model and typography | 4 | intermediate (30/60) | L1 | code_project, rich_text | 2d | Artefact | recommended |
| 3.2 | Flexbox, Grid and responsive design | 4 | intermediate (30/60) | L3 **REQ** | code_project, repo_link, image_design | 5d | Artefact | recommended |
| P3⚡ | *Phase Challenge:* Accessible Responsive Multi-Section Landing Page (HTML & CSS) | — | — | **Challenge** (Phase) | code_project, repo_link | 7d | — | — |
| 4.1 | JavaScript fundamentals, data and control flow | 4 | intermediate (30/60) | L2 | code_project, repo_link | 3d | Artefact | recommended |
| 4.2 | DOM, events, forms and asynchronous requests | 4 | intermediate (30/60) | L3 **REQ** | code_project, repo_link | 6d | Artefact | recommended |
| 5.1 | Git repositories, commits and branching | 4 | intermediate (30/60) | L2 | repo_link, rich_text | 3d | Artefact | recommended |
| 5.2 | Pull requests, conflict resolution and team conventions | 4 | intermediate (30/60) | L2 | repo_link, rich_text | 4d | Model A | recommended |
| P5⚡ | *Phase Challenge:* Collaborative Git Branch, Pull Request & Conflict-Resolution Lab | — | — | **Challenge** (Phase) | repo_link, rich_text | 7d | — | — |
| 6.1 | REST APIs, JSON and frontend data integration | 4 | advanced (40/80) | L2 | code_project, repo_link | 4d | Artefact | recommended |
| 6.2 | Builds, environments, hosting and deployment workflow | 4 | advanced (40/80) | L3 **REQ** | repo_link, code_project, rich_text | 14d | Model C | not_needed |
| P6⚡ | *Phase Challenge:* Capstone: API-Driven Web App with Git Workflow & Deployment Brief | — | — | **Challenge** (Capstone) | repo_link, code_project, rich_text | 21d | — | — |

### Frontend Development Foundations (`frontend-development-foundations`)
- **Category / Primary Skill:** Technology & Digital → Web Development (`web-development`)
- **Structure:** 8 phases, 16 lessons · **Batch:** 6
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `3acef753-23e2-e1c5-7dcb-f7a7c2d5a3ef`, currently 4 Q → target 100 Q)
- **Scope Note:** Deeper modern frontend engineering pathway extending beyond basic web/Git fundamentals into browser execution architecture, npm tooling, modular ES JavaScript, component-driven state & forms, client-side routing/caching, automated testing, performance/a11y budgets, frontend security/auth boundaries, error resilience, refactoring, and a documented portfolio app.

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Frontend architecture and browser execution | 4 | foundational (20/40) | L1 | rich_text | 2d | Model A | recommended |
| 1.2 | Tooling, package management and development scripts | 4 | foundational (20/40) | L1 | rich_text, code_project | 2d | Artefact | optional |
| 2.1 | Modern JavaScript syntax and data modelling | 4 | intermediate (30/60) | L2 | code_project, repo_link | 3d | Artefact | recommended |
| 2.2 | Async programming, errors and API integration | 4 | intermediate (30/60) | L2 | code_project, repo_link | 4d | Artefact | recommended |
| 3.1 | Components, props, state and composition | 4 | intermediate (30/60) | L2 | code_project, repo_link | 4d | Artefact | recommended |
| 3.2 | Forms, validation and state management | 4 | intermediate (30/60) | L3 **REQ** | code_project, repo_link | 5d | Artefact | recommended |
| P3⚡ | *Phase Challenge:* Component-Driven Interactive Form & Derived State Module | — | — | **Challenge** (Phase) | repo_link, code_project | 7d | — | — |
| 4.1 | Client-side routing and route composition | 4 | advanced (40/80) | L2 | code_project, repo_link | 4d | Artefact | recommended |
| 4.2 | Data fetching, caching and application state | 4 | advanced (40/80) | L2 | code_project, repo_link, rich_text | 4d | Artefact | optional |
| 5.1 | Frontend testing and debugging | 4 | advanced (40/80) | L3 **REQ** | repo_link, code_project, rich_text | 6d | Artefact | recommended |
| 5.2 | Accessibility, performance and responsive quality | 4 | advanced (40/80) | L2 | document, repo_link, rich_text | 4d | Model A | recommended |
| P5⚡ | *Phase Challenge:* Tested, Accessible & Performance-Audited Frontend Feature | — | — | **Challenge** (Phase) | repo_link, document | 10d | — | — |
| 6.1 | Authentication, authorisation and secure frontend patterns | 4 | advanced (40/80) | L3 **REQ** | code_project, rich_text | 5d | Artefact | recommended |
| 6.2 | Build, deployment, monitoring and final frontend project | 3 | advanced (40/80) | L2 | document, rich_text | 4d | Model A | optional |
| 7.1 | Reusable patterns, error boundaries and resilience | 3 | advanced (40/80) | L2 | code_project, repo_link | 4d | Artefact | optional |
| 7.2 | Code organisation, refactoring and technical debt | 4 | advanced (40/80) | L2 | repo_link, rich_text | 4d | Model A | optional |
| 8.1 | Project planning, review and technical documentation | 2 | advanced (40/80) | L2 | document, rich_text | 4d | Model C | not_needed |
| 8.2 | Final frontend application and demonstration | 2 | advanced (40/80) | L3 **REQ** | repo_link, code_project, document | 14d | Model C | not_needed |
| P8⚡ | *Phase Challenge:* Capstone: Tested, Secure & Documented Frontend Application | — | — | **Challenge** (Capstone) | repo_link, code_project, document | 21d | — | — |

### Data Analysis, Artificial Intelligence & Machine Learning (`data-analysis-ai-machine-learning`)
- **Category / Primary Skill:** Technology & Digital → Data Analysis (`data-analysis`)
- **Structure:** 6 phases, 12 lessons · **Batch:** 6
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `a1814372-d8c1-15f7-879d-577dfd665294`, currently 6 Q → target 100 Q)

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Data types, sources and analytical questions | 4 | foundational (20/40) | L1 | rich_text | 2d | Model A | optional |
| 1.2 | Data quality, ethics and privacy | 4 | foundational (20/40) | L2 | rich_text | 3d | Model B | recommended |
| 2.1 | Data cleaning, missing values and transformations | 4 | intermediate (30/60) | L2 | code_project, document, rich_text | 4d | Artefact | recommended |
| 2.2 | Exploratory analysis and descriptive statistics | 4 | intermediate (30/60) | L2 | document, code_project, rich_text | 4d | Artefact | recommended |
| P2⚡ | *Phase Challenge:* Data Quality Audit, Cleaning Log & Exploratory Profile | — | — | **Challenge** (Phase) | document, code_project, rich_text | 7d | — | — |
| 3.1 | Spreadsheet analysis, formulas and pivot tables | 4 | intermediate (30/60) | L2 | document, code_project | 4d | Artefact | recommended |
| 3.2 | Relational concepts, SQL and reproducible queries | 4 | advanced (40/80) | L3 **REQ** | code_project, rich_text | 5d | Artefact | recommended |
| 4.1 | Chart selection, visual encoding and dashboard design | 4 | intermediate (30/60) | L2 | image_design, document | 3d | Model A | recommended |
| 4.2 | Sampling, correlation, uncertainty and interpretation | 4 | advanced (40/80) | L2 | rich_text | 4d | Model A | recommended |
| P4⚡ | *Phase Challenge:* Executive Visual Story & Uncertainty Briefing | — | — | **Challenge** (Phase) | document, image_design, rich_text | 10d | — | — |
| 5.1 | Python for data analysis and reproducibility | 4 | advanced (40/80) | L3 **REQ** | code_project, repo_link, document | 6d | Artefact | recommended |
| 5.2 | AI, machine learning and model evaluation | 4 | advanced (40/80) | L2 | rich_text, document | 4d | Model B | recommended |
| 6.1 | Applied analytical project and model-risk review | 3 | advanced (40/80) | L2 | rich_text, document | 4d | Model C | not_needed |
| 6.2 | Final data analysis report and presentation | 2 | advanced (40/80) | L3 **REQ** | document, code_project, repo_link | 14d | Model C | not_needed |
| P6⚡ | *Phase Challenge:* Capstone: End-to-End Reproducible Data Analysis & Model-Risk Report | — | — | **Challenge** (Capstone) | document, code_project, repo_link | 21d | — | — |

### CVs, Interviews, Portfolios & Career Growth (`cv-interviews-and-portfolio`)
- **Category / Primary Skill:** Career & Professional Development → CV and Resume Writing (`cv-and-resume-writing`)
- **Structure:** 6 phases, 12 lessons · **Batch:** 7
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `8e0d2128-c6b5-bd8c-8fd5-0c95b79021a2`, currently 6 Q → target 100 Q)

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Career goals, role research and skills inventory | 4 | foundational (20/40) | L1 | rich_text | 2d | Model C | optional |
| 1.2 | Professional value proposition and career narrative | 4 | foundational (20/40) | L2 | rich_text | 3d | Model C | optional |
| 2.1 | CV versus resume, formats and section strategy | 4 | foundational (20/40) | L1 | rich_text | 2d | Model C | optional |
| 2.2 | Achievement statements and evidence-based bullet writing | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 4d | Model C | recommended |
| P2⚡ | *Phase Challenge:* CV Structure & Evidence-Based Achievement Rewrite Pack | — | — | **Challenge** (Phase) | document, rich_text | 7d | — | — |
| 3.1 | Job description analysis and keyword alignment | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model C | optional |
| 3.2 | Formatting, tailoring and quality assurance | 4 | intermediate (30/60) | L3 **REQ** | document | 5d | Artefact | recommended |
| 4.1 | Cover letter structure and persuasive evidence | 4 | intermediate (30/60) | L2 | rich_text, document | 3d | Model C | optional |
| 4.2 | Application tracking and professional correspondence | 4 | foundational (20/40) | L1 | rich_text | 2d | Model A | optional |
| 5.1 | Interview formats and STAR evidence | 4 | intermediate (30/60) | L2 | rich_text, document | 4d | Model C | recommended |
| 5.2 | Technical, behavioural and remote interview practice | 4 | intermediate (30/60) | L2 | audio_video, rich_text | 4d | Model C | recommended |
| P5⚡ | *Phase Challenge:* STAR Interview Evidence Bank & Mock-Answer Recording | — | — | **Challenge** (Phase) | rich_text, audio_video | 7d | — | — |
| 6.1 | Portfolio selection, case studies and presentation | 4 | advanced (40/80) | L2 | document, rich_text, repo_link | 5d | Model C | optional |
| 6.2 | Professional profiles, networking and references | 4 | advanced (40/80) | L3 **REQ** | document, rich_text, repo_link | 14d | Model C | not_needed |
| P6⚡ | *Phase Challenge:* Capstone: Job-Ready Application Dossier, Portfolio & Career Profile | — | — | **Challenge** (Capstone) | document, rich_text, repo_link | 21d | — | — |

### Freelancing, Client Management, Networking & Personal Finance (`freelancing-clients-and-personal-finance`)
- **Category / Primary Skill:** Career & Professional Development → Freelancing (`freelancing`)
- **Structure:** 6 phases, 12 lessons · **Batch:** 7
- **Course Final Exam:** 50 Q / 16m 40s (existing quiz `2af2370e-177c-7dbd-c93a-bf11a5b02e5f`, currently 6 Q → target 100 Q)

| Code | Lesson Title | Obj | KC Level (Bank) | Practical Level | Formats | Deadline | Model | Video |
|---|---|---:|---|---|---|---|---|---|
| 1.1 | Freelance markets, work models and expectations | 3 | foundational (20/40) | L1 | rich_text | 2d | Model C | optional |
| 1.2 | Niche, service offer and professional positioning | 3 | foundational (20/40) | L2 | rich_text | 3d | Model C | optional |
| 2.1 | Portfolio evidence and service case studies | 3 | intermediate (30/60) | L2 | rich_text, document | 3d | Model C | optional |
| 2.2 | Prospecting, proposals and platform profiles | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model C | recommended |
| 3.1 | Discovery, requirements and project scoping | 3 | intermediate (30/60) | L2 | rich_text, document | 3d | Model C | recommended |
| 3.2 | Pricing, estimates and negotiation | 4 | advanced (40/80) | L3 **REQ** | document, rich_text | 5d | Model C | recommended |
| P3⚡ | *Phase Challenge:* Client Discovery Scope, Deliverables & Pricing Proposal | — | — | **Challenge** (Phase) | document, rich_text | 7d | — | — |
| 4.1 | Contracts, milestones, payment terms and intellectual property | 3 | intermediate (30/60) | L1 | rich_text | 2d | Model A | optional |
| 4.2 | Project planning, communication and delivery | 4 | intermediate (30/60) | L2 | rich_text | 3d | Model A | optional |
| 5.1 | Client communication, feedback and conflict resolution | 4 | intermediate (30/60) | L3 **REQ** | rich_text, document | 4d | Model A | recommended |
| 5.2 | Record keeping, taxes, cash flow and financial discipline | 4 | advanced (40/80) | L2 | document, rich_text | 4d | Model C | recommended |
| P5⚡ | *Phase Challenge:* Freelance Operations: Scope-Change Script & Cash-Flow Tracker | — | — | **Challenge** (Phase) | document, rich_text | 10d | — | — |
| 6.1 | Networking, referrals and repeat-client systems | 3 | intermediate (30/60) | L1 | rich_text | 2d | Model A | optional |
| 6.2 | Final freelance business operating plan | 2 | advanced (40/80) | L3 **REQ** | document, rich_text | 14d | Model C | not_needed |
| P6⚡ | *Phase Challenge:* Capstone: Sustainable Freelance Practice Operating Plan | — | — | **Challenge** (Capstone) | document, rich_text | 21d | — | — |

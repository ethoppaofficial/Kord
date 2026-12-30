/**
 * Legacy curriculum seed data (test-only; not the live catalogue): digitalMarketingCourse.js. Exports: buildDigitalMarketingCourse.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { COURSE_THUMBNAILS } from '../../courseThumbnails.js';

/**
 * SEC-01: bundled knowledge-check answers are redacted (`correctIndex: null`);
 * real answer keys live server-side only. Widen the lesson input accepted here
 * so `LessonBlock.correctIndex` may be `null` without restoring any answers.
 * @typedef {Omit<import('../../../types/kord.d.ts').LessonBlock, 'correctIndex'> & { correctIndex?: number | null }} RedactedLessonBlock
 * @typedef {Omit<Partial<import('../../../types/kord.d.ts').Lesson>, 'blocks'> & { id: string; position: number; title: string; blocks?: RedactedLessonBlock[] }} RedactedLessonInput
 * @typedef {Omit<import('../../../types/kord.d.ts').CourseBuilderHelpers, 'buildLesson'> & { buildLesson(lesson: RedactedLessonInput): import('../../../types/kord.d.ts').Lesson }} RedactedCourseBuilderHelpers
 * @typedef {(helpers: RedactedCourseBuilderHelpers) => { course: import('../../../types/kord.d.ts').Course; challenge: import('../../../types/kord.d.ts').Challenge }} RedactedCourseBuilderFn
 */

/** @type {RedactedCourseBuilderFn} */
export function buildDigitalMarketingCourse({ buildLesson, buildActivity, addAssessment }) {
  const courseId = 'course-digital-marketing-foundations';
  const skillId = 'skill-digital-marketing-fundamentals';
  const associatedSkillIds = [
    'skill-digital-marketing-fundamentals',
    'skill-content-marketing',
    'skill-social-media-management',
    'skill-copywriting',
    'skill-marketing-analytics',
  ];
  const now = '2026-10-03T09:00:00.000Z';

  const phases = [
    {
      id: 'ph-dm-1',
      position: 1,
      title: 'Introduction to Digital Marketing',
      summary: 'Connect customer acquisition, conversion funnels, owned/earned/paid channels, and clear commercial objectives.',
      objectives: ['Map Awareness, Consideration, Conversion, and Retention funnel stages', 'Distinguish Owned, Earned, and Paid digital media channels'],
      difficulty: 'Beginner',
      estHours: 2.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-dm-1',
          phaseId: 'ph-dm-1',
          position: 1,
          title: 'Map a Full-Funnel Channel Matrix',
          description: 'Pick a real or fictional product and document one Owned, one Earned, and one Paid touchpoint supporting each funnel stage.',
          estMinutes: 25,
          instructions: 'Identify the primary conversion event (lead form, booking, or checkout) before choosing channels.',
          expectedOutput: '4-stage funnel table mapping channel + goal + CTA.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-dm-1-1',
          position: 1,
          title: 'The Digital Marketing Funnel & Media Trifecta',
          introduction: 'Random social posting wastes effort because different stages of buyer readiness require different messages and offers.',
          objectives: ['Explain Awareness, Consideration, Conversion, and Retention', 'Balance Owned, Earned, and Paid channels sustainably'],
          estMinutes: 25,
          blocks: [
            { id: 'dm11-1', type: 'heading', text: 'Owned, Earned, and Paid Media' },
            {
              id: 'dm11-2',
              type: 'table',
              title: 'Channel Categories in Modern Marketing',
              headers: ['Media Type', 'Examples', 'Strength & Risk'],
              rows: [
                ['Owned', 'Website, email list, blog, podcast', 'Full control and zero ad-platform rent; slower to build initially'],
                ['Earned', 'Word-of-mouth, shares, PR, reviews', 'Highest trust; requires consistently helpful products and content'],
                ['Paid', 'Meta Ads, Google Search, sponsored newsletters', 'Fast targeted reach; stops immediately when budget pauses'],
              ],
            },
            {
              id: 'dm11-3',
              type: 'knowledge_check',
              prompt: 'Why is an email subscriber list classified as Owned Media?',
              options: ['Because social algorithms control every send', 'Because you own direct permission and distribution independent of social algorithm changes', 'Because you pay per email read'],
              correctIndex: null,
              explanation: 'Owned media assets (website, email list) protect your business from sudden social reach drops.',
            },
          ],
          summary: 'Great marketing connects paid discovery and social reach directly into owned conversion assets.',
          takeaways: ['Every campaign starts with one primary business outcome', 'Do not build exclusively on rented social platforms'],
          furtherReading: [
            { title: 'Google Digital Garage: Fundamentals of Digital Marketing', url: 'https://skillshop.exceedlms.com/student/catalog' },
          ],
        }),
        buildLesson({
          id: 'les-dm-1-2',
          position: 2,
          title: 'Customer Journey Mapping & Value Propositions',
          introduction: 'Before writing copy or buying ads, define the exact friction your customer wants removed and why your solution wins.',
          objectives: ['Write a crisp 1-sentence value proposition', 'Spot friction gaps between ad promises and landing pages'],
          estMinutes: 20,
          blocks: [
            { id: 'dm12-1', type: 'definition', term: 'Message-Match', meaning: 'Continuity between the headline/promise in an ad or social post and the immediate hero headline on the landing page.' },
          ],
          summary: 'Clear message-match reduces bounce rates faster than tweaking button colours.',
          takeaways: ['Match landing page headlines to the link promise', 'Address top buyer objections transparently'],
          furtherReading: [
            { title: 'HubSpot Academy: Inbound Methodology', url: 'https://academy.hubspot.com/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-dm-2',
      position: 2,
      title: 'Audience Research',
      summary: 'Move beyond vague demographics by documenting buyer pain points, triggers, objections, and search intent.',
      objectives: ['Conduct lightweight voice-of-customer research from reviews and interviews', 'Build an actionable Ideal Customer Profile (ICP) grounded in real quotes'],
      difficulty: 'Beginner',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-dm-2',
          phaseId: 'ph-dm-2',
          position: 1,
          title: 'Voice-of-Customer Pain & Objection Sheet',
          description: 'Read 10 real public customer reviews in your target niche and extract 5 exact phrases describing frustrations, desired outcomes, and doubts.',
          estMinutes: 30,
          instructions: 'Record verbatim customer wording rather than marketing buzzwords.',
          expectedOutput: '5 verbatim customer pain/desire insights ready for copywriting.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-dm-2-1',
          position: 1,
          title: 'Jobs-to-Be-Done & Voice-of-Customer Mining',
          introduction: 'Demographics ("Women 25–40") never explain why someone buys; specific life triggers and frustrations do.',
          objectives: ['Separate superficial demographics from buying triggers', 'Extract persuasive hooks directly from customer reviews'],
          estMinutes: 25,
          blocks: [
            { id: 'dm21-1', type: 'example', title: 'Demographic vs Trigger-Based Persona', body: 'Weak: "Small business owners aged 30–50."\nStrong: "Solo clinic founders losing 4+ hours a week to manual appointment reminders and last-minute no-shows."' },
          ],
          summary: 'When you describe a buyer’s frustration better than they can, they immediately trust your solution.',
          takeaways: ['Mine 1-star and 4-star competitor reviews for honest buyer priorities', 'Anchor every persona in triggers, desired outcomes, and objections'],
          furtherReading: [
            { title: 'SparkToro: Audience Research Guide', url: 'https://sparktoro.com/blog/' },
          ],
        }),
        buildLesson({
          id: 'les-dm-2-2',
          position: 2,
          title: 'Segmentation & Search Intent Signals',
          introduction: 'Not every visitor is ready to buy today—segment cold learners cleanly from high-intent comparison shoppers.',
          objectives: ['Classify Informational, Comparative, and Transactional intent', 'Tailor offers cleanly to awareness level'],
          estMinutes: 20,
          blocks: [
            { id: 'dm22-1', type: 'bullets', title: 'Three Intent Tiers', items: ['Informational: "how to reduce bakery food waste" -> Offer checklist/guide', 'Comparative: "best POS system for cafes UK" -> Offer comparison matrix', 'Transactional: "book commercial espresso repair London" -> Direct booking form'] },
          ],
          summary: 'Aligning offer depth with buyer intent stops aggressive hard-selling to cold readers.',
          takeaways: ['Cold audiences convert better on low-friction guides or audits', 'High-intent searchers want transparent pricing and fast booking'],
          furtherReading: [
            { title: 'Ahrefs: Search Intent Explained', url: 'https://ahrefs.com/blog/search-intent/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-dm-3',
      position: 3,
      title: 'Content Marketing',
      summary: 'Plan educational content pillars, repurpose flagship guides into micro-assets, and build organic trust.',
      objectives: ['Define 3–4 repeatable content pillars tied to buyer questions', 'Repurpose one deep piece into short articles, carousels, and emails'],
      difficulty: 'Beginner',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-dm-3',
          phaseId: 'ph-dm-3',
          position: 1,
          title: 'Design a 3-Pillar Content Matrix & 1-to-4 Repurposing Plan',
          description: 'Define 3 educational content pillars for your campaign brand and outline how one flagship article turns into 4 platform-native posts.',
          estMinutes: 25,
          instructions: 'Include headline, target takeaway, and soft CTA for each asset.',
          expectedOutput: 'Content pillar plan with 4 derivative formats.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-dm-3-1',
          position: 1,
          title: 'Building Sustainable Content Pillars & Search Value',
          introduction: 'Consistent content marketing answers your audience’s real questions cleanly before asking for a sale.',
          objectives: ['Select 3–4 focused pillars overlapping expertise and customer pain', 'Avoid generic trend-chasing that attracts non-buyers'],
          estMinutes: 25,
          blocks: [
            { id: 'dm31-1', type: 'paragraph', text: 'Every brand needs only 3–4 clear pillars: (1) How-to tutorials solving immediate headaches, (2) Behind-the-scenes proof & case studies, (3) Myth-busting / honest comparisons, and (4) Timely product offers.' },
          ],
          summary: 'Focused content pillars build authority faster than random viral topics.',
          takeaways: ['Educate specifically around problems your product helps solve', 'Pair every educational guide with one natural next step'],
          furtherReading: [
            { title: 'Content Marketing Institute: Getting Started', url: 'https://contentmarketinginstitute.com/' },
          ],
        }),
        buildLesson({
          id: 'les-dm-3-2',
          position: 2,
          title: 'The 1-to-4 Content Repurposing Workflow',
          introduction: 'Small teams multiply output without burnout by turning one well-researched piece into native formats per channel.',
          objectives: ['Adapt a flagship idea cleanly for email, carousel, short video, and blog', 'Respect native platform formatting norms'],
          estMinutes: 20,
          blocks: [
            { id: 'dm32-1', type: 'steps', title: '1-to-4 Repurposing Loop', items: ['Write one 600-word practical guide or customer teardown.', 'Extract 5 visual steps into a LinkedIn/Instagram carousel.', 'Record a 60-second spoken walkthrough.', 'Send a crisp 150-word email lesson linking back to the full resource.'] },
          ],
          summary: 'Repurposing deepens message consistency while cutting production strain in half.',
          takeaways: ['Adapt format natively rather than copying identical links everywhere', 'Track which angles earn saves and replies'],
          furtherReading: [
            { title: 'Buffer: Content Repurposing Workflow', url: 'https://buffer.com/resources/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-dm-4',
      position: 4,
      title: 'Social Media Marketing',
      summary: 'Select the right social channels, structure balanced weekly cadences, spark genuine engagement, and format native posts.',
      objectives: ['Choose 1–2 primary platforms matched to audience habits instead of posting everywhere', 'Balance reach, trust-building, and conversion posts across a week'],
      difficulty: 'Beginner',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-dm-4',
          phaseId: 'ph-dm-4',
          position: 1,
          title: 'Draft 4 Platform-Native Social Posts for One Offer',
          description: 'Write hooks, body text, visual direction, and engagement prompts for 4 posts tailored to 2 chosen channels.',
          estMinutes: 30,
          instructions: 'Make sure the opening line earns attention without clickbait.',
          expectedOutput: '4 formatted social post drafts with visual briefs.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-dm-4-1',
          position: 1,
          title: 'Channel Selection & Platform-Native Mechanics',
          introduction: 'Each social network rewards distinct user intent—LinkedIn favours professional insights, Instagram carousels/Reels reward saves and shares, and YouTube rewards search depth.',
          objectives: ['Pick channels based on where buyers already spend decision time', 'Prioritise saves, shares, and meaningful comments over hollow likes'],
          estMinutes: 25,
          blocks: [
            { id: 'dm41-1', type: 'callout', title: 'Depth Beats Presence Everywhere', text: 'Executing excellently on two well-matched platforms outperforms copying mediocre links across six accounts.' },
          ],
          summary: 'Match channel culture and format natively, focusing on saves, shares, and conversations.',
          takeaways: ['Optimise first 2 lines above the "...see more" fold', 'Reply actively within the first hour to grow community trust'],
          furtherReading: [
            { title: 'Hootsuite: Social Media Strategy Guide', url: 'https://blog.hootsuite.com/how-to-create-a-social-media-marketing-plan/' },
          ],
        }),
        buildLesson({
          id: 'les-dm-4-2',
          position: 2,
          title: 'Community Engagement & Paid Amplification Basics',
          introduction: 'Organic social validates which messages resonate; targeted paid ads then scale proven creatives systematically.',
          objectives: ['Test hooks organically before putting ad spend behind them', 'Avoid vanity boost-post habits without conversion tracking'],
          estMinutes: 20,
          blocks: [
            { id: 'dm42-1', type: 'paragraph', text: 'Watch which organic posts earn unusually high saves, DMs, or link clicks—those proven hooks become your highest-confidence creative candidates when launching paid campaigns.' },
          ],
          summary: 'Let real organic engagement data guide paid campaign creative.',
          takeaways: ['Never boost posts blindly without defining target objective and landing page', 'Build real conversations in DMs and comments'],
          furtherReading: [
            { title: 'Meta Blueprint: Business Learning', url: 'https://www.facebook.com/business/learn' },
          ],
        }),
      ],
    },
    {
      id: 'ph-dm-5',
      position: 5,
      title: 'Copywriting',
      summary: 'Write persuasive, clear headlines, PAS/AIDA frameworks, specific benefits, and friction-free calls-to-action.',
      objectives: ['Translate technical product features into concrete customer outcomes', 'Structure landing sections and emails using Problem–Agitate–Solve (PAS) and AIDA'],
      difficulty: 'Intermediate',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-dm-5',
          phaseId: 'ph-dm-5',
          position: 1,
          title: 'Rewrite 3 Vague Headlines Using Feature -> Benefit + PAS',
          description: 'Take 3 generic product statements and craft specific benefit-led headlines plus one short PAS email body.',
          estMinutes: 30,
          instructions: 'Replace vague adjectives ("best", "revolutionary") with concrete timeframes, numbers, or outcomes.',
          expectedOutput: '3 crisp headlines + 1 PAS email draft.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-dm-5-1',
          position: 1,
          title: 'Clarity Over Cleverness: Features vs Outcomes',
          introduction: 'Confused visitors never buy. Good copywriting states what the product is, who it helps, and what concrete outcome it unlocks.',
          objectives: ['Convert features into customer-facing benefits', 'Eliminate vague marketing clichés'],
          estMinutes: 25,
          blocks: [
            { id: 'dm51-1', type: 'example', title: 'Feature vs Outcome Translation', body: 'Feature: "Automated CSV export every Friday."\nOutcome: "Send your weekly client performance summary in 30 seconds instead of rebuilding spreadsheets every Friday afternoon."' },
          ],
          summary: 'Specificity builds instant credibility; vague superlatives trigger scepticism.',
          takeaways: ['Write how real buyers speak', 'Lead with clarity before wordplay'],
          furtherReading: [
            { title: 'Copyhackers: Conversion Copywriting', url: 'https://copyhackers.com/' },
          ],
        }),
        buildLesson({
          id: 'les-dm-5-2',
          position: 2,
          title: 'AIDA, PAS, and Friction-Free Calls-to-Action',
          introduction: 'Proven narrative structures prevent rambling copy and lead naturally into one unmistakable next step.',
          objectives: ['Apply Problem–Agitate–Solve (PAS) cleanly in short ads and emails', 'Write specific low-friction CTA labels'],
          estMinutes: 25,
          blocks: [
            { id: 'dm52-1', type: 'definition', term: 'PAS Framework', meaning: 'Problem (name the reader’s exact pain), Agitate (highlight the cost of leaving it unsolved), Solve (introduce your clear path forward + CTA).' },
            {
              id: 'dm52-2',
              type: 'knowledge_check',
              prompt: 'Which button CTA removes ambiguity best on a service site?',
              options: ['Submit', 'Click Here', 'Book a Free 15-Min Audit'],
              correctIndex: null,
              explanation: 'Specific CTAs state both the exact action and what the visitor receives next.',
            },
          ],
          summary: 'PAS and clear CTAs give readers effortless momentum from hook to action.',
          takeaways: ['Keep one primary CTA per email or section', 'State clearly what happens after clicking'],
          furtherReading: [
            { title: 'NN/g: Writing Effective CTAs', url: 'https://www.nngroup.com/articles/call-to-action-buttons/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-dm-6',
      position: 6,
      title: 'Campaign Planning',
      summary: 'Coordinate multi-day launches combining editorial calendars, email sequences, paid touchpoints, and UTM tracking.',
      objectives: ['Design a cohesive 7-day launch calendar across complementary channels', 'Tag every campaign link cleanly with UTM parameters'],
      difficulty: 'Intermediate',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-dm-6',
          phaseId: 'ph-dm-6',
          position: 1,
          title: 'Draft a Campaign Brief & UTM Naming Sheet',
          description: 'Define campaign objective, KPI target, audience, budget split, and standardised utm_source/utm_medium/utm_campaign tags.',
          estMinutes: 25,
          instructions: 'Keep all UTM values lowercase with hyphens or underscores consistently.',
          expectedOutput: '1-page launch brief + 4 tagged campaign URLs.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-dm-6-1',
          position: 1,
          title: 'Architecting a 7-Day Integrated Campaign Arc',
          introduction: 'Single posts get forgotten within hours; a structured 7-day sequence builds curiosity, addresses proof and objections, and closes cleanly.',
          objectives: ['Sequence Warm-Up, Proof, Objection-Handling, and Deadline days', 'Coordinate social, email, and landing page messaging'],
          estMinutes: 25,
          blocks: [
            {
              id: 'dm61-1',
              type: 'table',
              title: '7-Day Campaign Momentum Blueprint',
              headers: ['Days', 'Focus', 'Primary Channels'],
              rows: [
                ['Days 1–2', 'Problem awareness & teaser insight', 'Social carousel + educational email'],
                ['Days 3–4', 'Solution reveal & social proof / case study', 'Landing page + short video + retargeting'],
                ['Days 5–6', 'FAQ, objection busting & behind-the-scenes', 'Email + community Q&A'],
                ['Day 7', 'Final reminder & clear conversion deadline', 'Direct CTA email + final social story'],
              ],
            },
          ],
          summary: 'A sequenced campaign answers buyer questions progressively instead of repeating "Buy now!" seven times.',
          takeaways: ['Never launch an email or social promo before the destination page is live and tested', 'Coordinate channel messaging daily'],
          furtherReading: [
            { title: 'Google Campaign URL Builder', url: 'https://ga-dev-tools.google/campaign-url-builder/' },
          ],
        }),
        buildLesson({
          id: 'les-dm-6-2',
          position: 2,
          title: 'UTM Attribution Hygiene & Launch Readiness',
          introduction: 'Without clean UTM tags, your analytics dashboard groups newsletter clicks and social promos under "Direct / Unknown".',
          objectives: ['Standardise utm_source, utm_medium, and utm_campaign', 'Verify mobile checkout/form completion end-to-end before Day 1'],
          estMinutes: 20,
          blocks: [
            { id: 'dm62-1', type: 'code', title: 'Clean Tagged Link Example', language: 'text', code: 'https://harbourbakery.example/spring-box?utm_source=instagram&utm_medium=social&utm_campaign=spring_launch_2026' },
          ],
          summary: 'Clean UTM tagging guarantees you know exactly which day and channel drove real results.',
          takeaways: ['Never put UTM parameters on internal website links', 'Test every tagged link on mobile before scheduling'],
          furtherReading: [
            { title: 'Google Analytics: Campaign Attribution', url: 'https://support.google.com/analytics/answer/10917952' },
          ],
        }),
      ],
    },
    {
      id: 'ph-dm-7',
      position: 7,
      title: 'Digital Marketing Analytics',
      summary: 'Separate vanity metrics from actionable KPIs—CTR, Conversion Rate, CPA, CAC, ROAS, and cohort retention.',
      objectives: ['Calculate CTR, Conversion Rate, CPA, and ROAS accurately', 'Diagnose where a campaign funnel is leaking before changing ads blindly'],
      difficulty: 'Intermediate',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-dm-7',
          phaseId: 'ph-dm-7',
          position: 1,
          title: 'Diagnose a Mock Campaign Funnel Table',
          description: 'Calculate CTR, Landing Page Conversion Rate, and CPA for two sample campaigns and decide which bottleneck to fix first.',
          estMinutes: 30,
          instructions: 'Campaign A: 10,000 impressions, 300 clicks, 3 leads ($300 spend). Campaign B: 10,000 impressions, 70 clicks, 14 leads ($300 spend). Explain what each pair reveals.',
          expectedOutput: 'Calculated metrics + diagnostic action for both campaigns.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-dm-7-1',
          position: 1,
          title: 'Actionable KPIs vs Vanity Metrics',
          introduction: 'Impressions and page views feel reassuring, yet revenue and qualified leads determine whether marketing actually works.',
          objectives: ['Compute CTR, CVR, CPA, and ROAS from raw numbers', 'Tie every metric to a clear decision'],
          estMinutes: 25,
          blocks: [
            {
              id: 'dm71-1',
              type: 'table',
              title: 'Core Funnel Diagnostics',
              headers: ['Metric', 'Formula', 'What Low Performance Means'],
              rows: [
                ['CTR (Click-Through Rate)', 'Clicks / Impressions × 100', 'Weak hook, unclear creative, or mismatched audience'],
                ['CVR (Conversion Rate)', 'Conversions / Landing Visits × 100', 'Slow page, broken message-match, or unclear offer'],
                ['CPA (Cost Per Acquisition)', 'Total Spend / Conversions', 'Unit economics unsustainable unless CVR or AOV rises'],
              ],
            },
          ],
          summary: 'Inspecting pairs of metrics reveals immediately whether to fix the ad hook or the landing page.',
          takeaways: ['High CTR + low CVR usually signals a landing page or offer issue', 'Low CTR + high CVR means the offer converts well once clicked—scale better hooks'],
          furtherReading: [
            { title: 'Google Analytics 4 Skillshop', url: 'https://skillshop.withgoogle.com/' },
          ],
        }),
        buildLesson({
          id: 'les-dm-7-2',
          position: 2,
          title: 'Attribution Windows & Honest Performance Reporting',
          introduction: 'Buyers rarely convert on their very first click; responsible reporting explains assumptions cleanly.',
          objectives: ['Distinguish first-click vs last-click attribution', 'Present weekly performance using Bottom-Line-Up-Front clarity'],
          estMinutes: 20,
          blocks: [
            { id: 'dm72-1', type: 'paragraph', text: 'Report weekly findings with three crisp numbers upfront (Spend, Qualified Leads/Sales, CPA/ROAS), followed by one diagnosed bottleneck and the next concrete test.' },
          ],
          summary: 'Transparent reporting builds stakeholder confidence even during testing weeks.',
          takeaways: ['Pair relative percentages with raw volume counts', 'Document external changes (pricing, outages) beside trend charts'],
          furtherReading: [
            { title: 'Avinash Kaushik: Occam’s Razor Analytics', url: 'https://www.kaushik.net/avinash/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-dm-8',
      position: 8,
      title: 'Campaign Optimisation',
      summary: 'Run disciplined single-variable A/B tests, catch creative fatigue, and iterate campaigns systematically.',
      objectives: ['Formulate testable hypotheses (Change X -> Improve Y -> Because Z)', 'Avoid ending A/B tests prematurely on tiny sample sizes'],
      difficulty: 'Intermediate',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-dm-8',
          phaseId: 'ph-dm-8',
          position: 1,
          title: 'Write 2 Structured A/B Test Hypotheses',
          description: 'Write two experiment cards specifying variable changed, control vs variant, primary success metric, and minimum sample threshold.',
          estMinutes: 25,
          instructions: 'Test only one major variable per experiment (e.g., headline angle OR hero visual, not five things at once).',
          expectedOutput: '2 clean A/B experiment plans.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-dm-8-1',
          position: 1,
          title: 'Hypothesis-Driven A/B Testing & Sample Discipline',
          introduction: 'Changing five elements simultaneously leaves you unable to tell which change helped—or hurt.',
          objectives: ['Isolate one independent variable per test', 'Write crisp If/Then/Because test hypotheses'],
          estMinutes: 25,
          blocks: [
            { id: 'dm81-1', type: 'example', title: 'Clean Experiment Hypothesis', body: 'If we change our landing headline from "Modern Dental Care" to "Same-Week Gentle Checkups with Transparent Fixed Pricing", then booking clicks will increase because anxious patients value predictable cost and speed.' },
          ],
          summary: 'Structured experiments turn campaign losses into compounding customer insights.',
          takeaways: ['Wait for meaningful conversion volume before declaring a winner', 'Document losing tests so teams never repeat them'],
          furtherReading: [
            { title: 'Optimizely: A/B Testing Glossary', url: 'https://www.optimizely.com/optimization-glossary/ab-testing/' },
          ],
        }),
        buildLesson({
          id: 'les-dm-8-2',
          position: 2,
          title: 'Diagnosing Creative Fatigue & Budget Reallocation',
          introduction: 'Even winning ads and social formats tire out once core audiences have seen them repeatedly.',
          objectives: ['Spot rising Frequency + falling CTR as fatigue signals', 'Refresh hooks cleanly without resetting winning audience learnings'],
          estMinutes: 20,
          blocks: [
            { id: 'dm82-1', type: 'bullets', title: 'Three Signs of Creative Fatigue', items: ['Frequency climbs above 3.5–4.0 on prospecting sets', 'CTR drops steadily across 5 consecutive days', 'CPC climbs even though landing page CVR stays flat'] },
          ],
          summary: 'Continuous creative refresh keeps acquisition costs stable without constant budget panic.',
          takeaways: ['Rotate 2–3 fresh visual hooks before frequency spikes', 'Shift budget gradually toward verified lower-CPA segments'],
          furtherReading: [
            { title: 'Meta Business Help: Ad Fatigue', url: 'https://www.facebook.com/business/help' },
          ],
        }),
      ],
    },
  ];

  const course = {
    id: courseId,
    skillId,
    associatedSkillIds,
    slug: 'digital-marketing-foundations',
    title: 'Digital Marketing Foundations',
    description: 'Learn full-funnel digital marketing from audience research, content pillars, social strategy, and conversion copywriting to campaign planning, analytics, and optimisation.',
    targetAudience: 'Beginners, founders, freelancers, and junior marketers planning structured growth campaigns.',
    difficulty: 'Beginner',
    estimatedDurationWeeks: 8,
    recommendedWeeklyHours: 4.5,
    recommendedSchedule: '1 module (2 lessons + 1 applied worksheet) per week',
    prerequisites: ['No prior marketing background required'],
    thumbnailUrl: COURSE_THUMBNAILS['digital-marketing-foundations'] || '',
    authorName: 'Kord Growth & Marketing Faculty',
    publicationStatus: 'published',
    version: 1,
    createdAt: now,
    updatedAt: now,
    position: 1,
    outcomes: [
      'Map customer journeys across Owned, Earned, and Paid channels cleanly',
      'Conduct voice-of-customer audience research and write PAS/AIDA conversion copy',
      'Plan a 7-day multi-channel campaign complete with standardised UTM attribution',
      'Interpret CTR, CVR, CPA, and ROAS metrics to design disciplined A/B tests',
    ],
    completionRules: {
      requireAllRequiredLessons: true,
      requireAllActivities: true,
      requireAllAssessments: true,
      requireChallengeSubmission: true,
      requireChallengeApproval: true,
    },
    phases,
  };

  addAssessment({
    id: 'quiz-dm-1',
    skillId,
    courseId,
    phaseId: 'ph-dm-4',
    quizType: 'phase',
    title: 'Strategy, Research & Content Foundations Assessment',
    description: 'Check mastery of media categories, audience triggers, content pillars, and social platform selection.',
    passPercent: 70,
    timeLimitMinutes: 15,
    maxAttempts: 5,
    questions: [
      {
        id: 'q-dm-1-1',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'What is "Message-Match" in digital marketing?',
        options: ['Using identical hashtags on every platform', 'Alignment between the promise in an ad/post and the headline on the landing page', 'Matching ad font colour to browser chrome'],
        correctIndex: null,
        explanation: 'Visitors stay when the landing page immediately reinforces the exact promise they clicked.',
      },
      {
        id: 'q-dm-1-2',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'Which research input yields the strongest ad and landing-page hooks?',
        options: ['Guessing trendy buzzwords', 'Verbatim customer frustrations and desired outcomes from reviews/interviews', 'Copying competitor mission statements'],
        correctIndex: null,
        explanation: 'Real customer language mirrors how target buyers think about their problems.',
      },
      {
        id: 'q-dm-1-3',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'What does 1-to-4 content repurposing accomplish?',
        options: ['Transforms one well-researched flagship piece into native formats across channels', 'Spams identical screenshots hourly', 'Replaces analytics tracking'],
        correctIndex: null,
        explanation: 'Adapting one core idea natively saves time while respecting each channel’s format.',
      },
    ],
  });

  addAssessment({
    id: 'quiz-dm-2',
    skillId,
    courseId,
    phaseId: 'ph-dm-8',
    quizType: 'course_exam',
    title: 'Digital Marketing Foundations Course Exam',
    description: 'Comprehensive exam covering copywriting frameworks, campaign planning, UTMs, funnel metrics, and A/B testing.',
    passPercent: 75,
    timeLimitMinutes: 20,
    maxAttempts: 4,
    questions: [
      {
        id: 'q-dm-2-1',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'An ad achieves a strong 3.4% CTR, but landing page conversion rate is 0.2%. Where should you investigate first?',
        options: ['Landing page load speed, clarity, and message-match', 'Making the ad thumbnail brighter', 'Changing the UTM campaign name'],
        correctIndex: null,
        explanation: 'High CTR proves the ad earns clicks; low landing CVR points straight to post-click friction or mismatch.',
      },
      {
        id: 'q-dm-2-2',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'Why should UTM tags never be added to internal navigation links inside your own website?',
        options: ['They overwrite the visitor’s original acquisition source in analytics', 'They slow down CSS loading', 'Browsers block ? characters internally'],
        correctIndex: null,
        explanation: 'Internal UTMs start a new session and erase true external attribution data.',
      },
      {
        id: 'q-dm-2-3',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'In an A/B test, why do disciplined marketers alter only one primary variable per experiment?',
        options: ['To run tests faster with zero analytics', 'So performance differences can be cleanly attributed to that specific change', 'Because landing pages allow one button'],
        correctIndex: null,
        explanation: 'Changing multiple unrelated pieces simultaneously muddies cause-and-effect.',
      },
    ],
  });

  const challenge = {
    id: 'chal-dm-capstone',
    skillId,
    courseId,
    phaseId: 'ph-dm-8',
    title: 'Final Practical Project: Develop a Seven-Day Integrated Marketing Campaign',
    brief: 'Plan and draft a complete 7-day marketing campaign for a real or fictional product/service, connecting audience research, daily channel deliverables, copywriting, UTM tracking, and optimisation KPIs.',
    instructions: 'Include: (1) Target audience ICP + core value proposition, (2) Day 1–7 channel calendar (Social, Email, and Paid/Landing touchpoints), (3) At least 2 complete copy deliverables (1 PAS email + 2 social posts), (4) Standardised UTM link plan, and (5) Primary KPIs + 1 Day-8 A/B test plan.',
    expectedDeliverables: [
      'Complete 7-day campaign plan (submitted directly as structured text, PDF/DOCX/CSV upload, or public Notion/Docs link)',
      'Target audience profile, copy deliverables, UTM schema, and success metrics',
    ],
    allowedEvidenceTypes: ['written', 'file', 'project_url', 'screenshot'],
    allowedMimeTypes: [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/csv',
      'text/plain',
      'image/png',
      'image/jpeg',
    ],
    maxFileSizeMb: 20,
    isRequired: true,
    submissionFormat: 'Written campaign blueprint, PDF/DOCX/CSV upload, or shared document link',
    deliverableHint: 'Paste your 7-day campaign plan directly or upload a PDF/DOCX/CSV document with your UTM table and copy drafts.',
    maxScore: 25,
    passingScore: 18,
    rubric: [
      { id: 'r1', label: 'Audience Alignment & Value Proposition', description: 'Clear ICP triggers, objections, and coherent offer positioning.', maxPoints: 6, weightPercent: 24 },
      { id: 'r2', label: '7-Day Sequencing & Copy Quality', description: 'Logical multi-day arc with specific, outcome-driven copy and clear CTAs.', maxPoints: 7, weightPercent: 28 },
      { id: 'r3', label: 'UTM Hygiene & Measurement Plan', description: 'Consistent UTM links and actionable funnel KPIs (CTR, CVR, CPA).', maxPoints: 6, weightPercent: 24 },
      { id: 'r4', label: 'Optimisation Readiness', description: 'Concrete post-launch diagnostic thresholds and A/B test hypothesis.', maxPoints: 6, weightPercent: 24 },
    ],
  };

  return { course, challenge };
}

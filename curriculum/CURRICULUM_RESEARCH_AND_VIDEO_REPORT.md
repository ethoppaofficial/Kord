# Kord Curriculum Research, Source Mapping & Embedded Video Report

> Date checked: **2026-12-21** · Verified baseline: **7 categories · 14 approved skills · 14 active courses · 92 phases · 184 lessons**
> Research metadata stays strictly internal and separate from learner-facing lessons. Zero fabricated IDs, zero copied third-party content, zero production changes.

## 1. Current Research & Video Verification Totals

| Metric | Count | Status |
|---|---:|---|
| Approved lessons covered by course/phase platform research | 184 / 184 | Complete (100% mapped) |
| Unique authoritative platform references mapped | 39 | Across all 14 courses |
| Total lesson-to-source mapping rows | 325 | `curriculum/research_source_register.json` |
| Live-verified embeddable YouTube videos | 23 | `oEmbed 200 + embed HTML 200` (all 7 categories covered) |
| Lessons with verified primary video so far | 20 | 3 lessons also have supplementary video |
| Lessons pending video sourcing (Wave 2+) | 148 | Honestly flagged `pending_verification` |
| Lessons where video is not needed (capstones/assembly) | 16 | Written instruction complete standalone |
| Rejected video candidates (audit trail) | 1 | Excluded unofficial third-party reupload |

## 2. Live-Verified Embedded YouTube Videos (Wave 1 Flagship Set)

Every video below was retrieved via live web search and verified on 2026-12-21 against both YouTube `oEmbed` (`HTTP 200`) and `/embed/<id>` (`HTTP 200`, no restriction flags). Formatted directly for `src/lib/videoProvider.js` inside `curriculum/embedded_video_mapping.json`.

| Course | Lesson | Role | Video Title | Creator / Channel | Video ID | Embeddable |
|---|---|---|---|---|---|---|
| `communication-and-public-speaking` | 2.1 | primary | Active Listening Skills | Alexander Lyon Communication Coach | `7wUCyjiyXdg` | Yes |
| `communication-and-public-speaking` | 4.2 | primary | How to Organize a Speech or Presentation | Alexander Lyon Communication Coach | `4bwDr7WVBwo` | Yes |
| `communication-and-public-speaking` | 6.1 | primary | Ethos Pathos Logos | Alexander Lyon Communication Coach | `2ey232I5nUk` | Yes |
| `creative-writing-foundations` | 2.1 | primary | Lecture #10: Characters Part 2 — Brandon Sanderson on Writing Science Fiction and Fantasy | Brandon Sanderson | `fJfE-HMfSkk` | Yes |
| `creative-writing-foundations` | 2.2 | primary | Lecture #4: Viewpoint and Q&A — Brandon Sanderson on Writing Science Fiction and Fantasy | Brandon Sanderson | `zVXFNw-xz3Y` | Yes |
| `technical-writing-documentation` | 1.1 | primary | What nobody tells you about documentation | PyCon AU | `t4vKPhjcMZg` | Yes |
| `entrepreneurship-foundations` | 2.2 | primary | Eric Migicovsky - How to Talk to Users | Y Combinator | `MT4Ig2uqjTc` | Yes |
| `entrepreneurship-foundations` | 4.1 | primary | Business Model Canvas Explained: Everything You Need to Know | Nick Himo | `-xjHVbAl5H8` | Yes |
| `digital-marketing-foundations` | 3.2 | primary | Complete SEO Course for Beginners: Learn to Rank #1 in Google | Ahrefs | `xsVTqzratPs` | Yes |
| `digital-marketing-foundations` | 6.1 | primary | Google Analytics 4 tutorial for beginners (2025) || GA4 tutorial for beginners || GA4 course | Analytics Mania - Google Analytics & Tag Manager | `mKu6FI53BxE` | Yes |
| `graphic-design-foundations` | 1.2 | primary | The FULL Guide To Visual Hierarchy (Fix Your Design Balance) | Satori Graphics | `5yjYe9aDSBM` | Yes |
| `graphic-design-foundations` | 2.1 | primary | Graphic Design Tutorial: Typography Design & Art Direction pt. 1 | The Futur Academy | `_1MIAMxixag` | Yes |
| `ui-ux-digital-product-design` | 5.1 | primary | Build a Design System - Full Course | UI Collective | `opTANvl9G1g` | Yes |
| `ui-ux-digital-product-design` | 6.2 | primary | Usability Testing 101 | NNgroup | `n8MnoJyl3W4` | Yes |
| `ui-ux-digital-product-design` | 6.2 | supplementary | Usability Testing w. 5 Users: Design Process (video 1 of 3) | NNgroup | `RhgUirqki50` | Yes |
| `web-development-and-git` | 2.1 | primary | Semantic HTML Tags | HTML5 Semantic Elements Tutorial | Dave Gray | `kX3TfdUqpuU` | Yes |
| `web-development-and-git` | 3.2 | primary | Learn CSS Grid in 20 Minutes | Web Dev Simplified | `9zBsdzdE4sM` | Yes |
| `web-development-and-git` | 3.2 | supplementary | CSS Grid Layout Crash Course | Traversy Media | `jV8B24rSN5o` | Yes |
| `web-development-and-git` | 5.1 | primary | Git Branches Tutorial | freeCodeCamp.org | `e2IbNHi4uCI` | Yes |
| `data-analysis-ai-machine-learning` | 3.2 | primary | Learn SQL Beginner to Advanced in Under 4 Hours | Alex The Analyst | `OT1RErkfLNQ` | Yes |
| `data-analysis-ai-machine-learning` | 3.2 | supplementary | SQL Tutorial - Full Database Course for Beginners | freeCodeCamp.org | `HXV3zeQKqGY` | Yes |
| `cv-interviews-and-portfolio` | 5.1 | primary | How to Ace Interviews Using the STAR Technique | Indeed | Indeed | `PuZw3PEECIU` | Yes |
| `freelancing-clients-and-personal-finance` | 3.2 | primary | How To Charge For Design—Value Based Pricing | The Futur | `ivKnj9ffcmE` | Yes |

### Rejected Candidate Log
- **`fYShhSPRAxU`** (*Sanderson 2016.11 - Dialogue & Agents* by `zmunk`) — **Rejected** for `creative-writing-foundations 5.1`: Third-party reupload channel (`@zmunk`), not official university/creator channel. Replace with an official creator dialogue craft video during Batch 1 video sourcing.

## 3. Authoritative Platform Reference Register (All 14 Courses)

| Course | Platform | Reference Title | Verification | Recommendation | Access Caveat |
|---|---|---|---|---|---|
| `communication-and-public-speaking` | Coursera | Introduction to Public Speaking | partially_verified | use | Full video lectures and peer-graded assignments require Coursera audit/enrollment. |
| `communication-and-public-speaking` | Coursera | Dynamic Public Speaking Specialization | partially_verified | supplementary | Subscription/audit required to inspect internal quizzes. |
| `communication-and-public-speaking` | Coursera | Active Listening: Enhancing Communication Skills | partially_verified | supplementary | Internal lesson scripts gated. |
| `communication-and-public-speaking` | Toastmasters International | Pathways Learning Experience (Practice Model) | partially_verified | use | Club materials are member-gated. |
| `communication-and-public-speaking` | MIT OpenCourseWare | Management & Professional Communication Materials | partially_verified | supplementary | Selected courses only; not a beginner speech series. |
| `creative-writing-foundations` | Coursera | Creative Writing Specialization (Plot, Character, Setting & Style, Capstone) | partially_verified | use | Peer-review assignments and full lectures require Coursera access. |
| `creative-writing-foundations` | Reedsy | Reedsy Learning / Dialogue & Fiction Guides | partially_verified | supplementary | Selected courses delivered by email sequence. |
| `technical-writing-documentation` | Google for Developers | Technical Writing One & Two (+ Error Messages & Accessibility modules) | verified | use | Open free self-study documentation; publicly accessible. |
| `technical-writing-documentation` | Diátaxis | The Diátaxis Documentation Framework | verified | use | Open framework documentation at diataxis.fr. |
| `entrepreneurship-foundations` | Strategyzer | Business Model Canvas & Value Proposition Frameworks | partially_verified | use | Public canvas concepts verified; paid courses gated. |
| `entrepreneurship-foundations` | OpenStax / Entrepreneurship.org | Lean Startup & Customer Discovery Reference Frameworks | partially_verified | use | Individual chapters should be cross-checked during Stage 3 drafting. |
| `entrepreneurship-foundations` | Coursera / edX | University Entrepreneurship Specializations (Wharton, Univ. of Maryland, MITx) | partially_verified | supplementary | Gated video lectures/quizzes; overview confirmed only. |
| `business-planning-operating-models` | U.S. Small Business Administration (SBA) | SBA Business Plan Guides & Learning Center | partially_verified | use | U.S.-centric regulatory references must be labelled clearly as illustrative for global Kord learners. |
| `business-planning-operating-models` | SCORE | Financial Projections, Cash Flow & Break-Even Templates | partially_verified | use | Templates require free download inspection in Stage 3. |
| `business-planning-operating-models` | Coursera | Business and Financial Modeling Specialization | partially_verified | supplementary | Full modules require enrollment. |
| `business-planning-operating-models` | Mindluster | Financial Modeling & Entrepreneurship Tutorials | partially_verified | investigate | Individual video embeds require verification; treat as structural benchmark only. |
| `digital-marketing-foundations` | Google Skillshop / Digital Garage | Fundamentals of Digital Marketing & Google Analytics / Ads Certifications | partially_verified | use | Course modules require free Google login. |
| `digital-marketing-foundations` | HubSpot Academy | Digital Marketing, SEO, Email Marketing & Inbound Certifications | partially_verified | use | Full lesson transcripts behind free account login. |
| `social-media-community-growth` | HubSpot Academy | Social Media Certification Course | partially_verified | use | Account required for full syllabus. |
| `social-media-community-growth` | Coursera (Meta) | Meta Social Media Marketing & Community Management Professional Certificates | partially_verified | use | Subscription/audit required for full modules. |
| `graphic-design-foundations` | Coursera (CalArts) | Graphic Design Specialization (Fundamentals, Typography, Imagemaking, History) | partially_verified | use | Full lectures/assignments behind Coursera enrollment. |
| `graphic-design-foundations` | Adobe Learn | Illustrator, Photoshop & InDesign Core Production Guides | partially_verified | use | Software-specific UI steps kept tool-agnostic inside Kord lessons. |
| `ui-ux-digital-product-design` | Coursera (Google) | Google UX Design Professional Certificate | partially_verified | use | Gated graded exercises; overview verified. |
| `ui-ux-digital-product-design` | Nielsen Norman Group (NN/g) | 10 Usability Heuristics, Research Methods & Usability Testing Guidelines | verified | use | Open free articles publicly accessible; paid courses excluded. |
| `web-development-and-git` | MDN Web Docs | HTML, CSS, JavaScript, HTTP & Accessibility Guides | verified | use | Open, publicly accessible. |
| `web-development-and-git` | The Odin Project | Foundations Curriculum (HTML, CSS, JS, Git) | verified | use | Open, publicly accessible. |
| `web-development-and-git` | freeCodeCamp | Responsive Web Design & JavaScript Curricula | verified | use | Open, publicly accessible. |
| `frontend-development-foundations` | web.dev | Learn Accessibility, Performance & Core Web Vitals Guides | verified | use | Open, publicly accessible. |
| `frontend-development-foundations` | MDN Web Docs | ES Modules, Client-Side Security, CORS, CSP & Web APIs | verified | use | Open, publicly accessible. |
| `frontend-development-foundations` | Microsoft Learn & Coursera (Meta) | Front-End Developer Paths (Components, Testing, Tooling, Security) | partially_verified | use | Coursera labs subscription-gated; Microsoft Learn free. |
| `data-analysis-ai-machine-learning` | Coursera (Google) | Google Data Analytics Professional Certificate | partially_verified | use | Full assignments require enrollment. |
| `data-analysis-ai-machine-learning` | IBM SkillsBuild / Coursera (IBM) | IBM Data Analyst Modules (Python, Pandas, SQL, Dashboards) | partially_verified | use | Free badge paths require IBM login. |
| `data-analysis-ai-machine-learning` | Khan Academy | Statistics & Probability Reference Track | partially_verified | use | Open free platform. |
| `data-analysis-ai-machine-learning` | Kaggle Learn | Pandas & Intro/Intermediate Machine Learning Micro-Courses | partially_verified | use | Requires free account to run hosted notebooks. |
| `cv-interviews-and-portfolio` | Harvard Mignone Center / Extension School (CARC) | Resume & Cover Letter Guides / Action-Verb & Single-Column Standard | partially_verified | use | Public guide pages verified; advising appointments internal. |
| `cv-interviews-and-portfolio` | Coursera / edX | Career Success, Interview Prep & STAR Method Courses | partially_verified | supplementary | Gated graded mock reviews. |
| `freelancing-clients-and-personal-finance` | Coursera (CalArts) | Building Your Freelancing Career Specialization | partially_verified | use | Full modules require enrollment. |
| `freelancing-clients-and-personal-finance` | U.S. Small Business Administration (SBA) | Micro-Business Financial, Legal & Tax Basics Guides | partially_verified | use | U.S.-centric tax rates/rules must be generalised with local-accountant disclaimers. |
| `freelancing-clients-and-personal-finance` | Mindluster | Freelancing Essentials & Client Systems Tutorials | partially_verified | investigate | Individual lesson content not verified for embedding. |

## 4. Video & Research Gap Summary (Next Waves)

- **148 lessons** remain honestly marked `pending_verification` for lesson-level YouTube video sourcing across Batches 1–7 (zero placeholder or guessed IDs inserted).
- **Exact video durations** are left blank in `embedded_video_mapping.json` until verified on live playback inspection during Stage 6/8 QA.
- **Next recommended batch:** Complete lesson-level video sourcing + full written instructional content (900–1,600w), question banks (40–80 Q/lesson), and practical assignments for **Batch 1** (`communication-and-public-speaking` + `creative-writing-foundations`, 28 lessons).

### Pending Video Sourcing Count by Course

| Course | Total Lessons | Verified Video | Pending Video | Not Needed |
|---|---:|---:|---:|---:|
| `communication-and-public-speaking` | 16 | 3 | 12 | 1 |
| `creative-writing-foundations` | 12 | 2 | 9 | 1 |
| `technical-writing-documentation` | 12 | 1 | 10 | 1 |
| `entrepreneurship-foundations` | 12 | 2 | 9 | 1 |
| `business-planning-operating-models` | 12 | 0 | 11 | 1 |
| `digital-marketing-foundations` | 16 | 2 | 12 | 2 |
| `social-media-community-growth` | 12 | 0 | 11 | 1 |
| `graphic-design-foundations` | 16 | 2 | 13 | 1 |
| `ui-ux-digital-product-design` | 12 | 2 | 10 | 0 |
| `web-development-and-git` | 12 | 3 | 8 | 1 |
| `frontend-development-foundations` | 16 | 0 | 14 | 2 |
| `data-analysis-ai-machine-learning` | 12 | 1 | 9 | 2 |
| `cv-interviews-and-portfolio` | 12 | 1 | 10 | 1 |
| `freelancing-clients-and-personal-finance` | 12 | 1 | 10 | 1 |

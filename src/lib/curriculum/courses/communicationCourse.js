/**
 * Legacy curriculum seed data (test-only; not the live catalogue): communicationCourse.js. Exports: buildCommunicationCourse.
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
export function buildCommunicationCourse({ buildLesson, buildActivity, addAssessment }) {
  const courseId = 'course-communication-public-speaking';
  const skillId = 'skill-public-speaking';
  const associatedSkillIds = [
    'skill-public-speaking',
    'skill-effective-communication',
    'skill-presentation-skills',
    'skill-persuasion-and-influence',
    'skill-active-listening',
  ];
  const now = '2026-10-04T09:00:00.000Z';

  const phases = [
    {
      id: 'ph-cm-1',
      position: 1,
      title: 'Communication Fundamentals',
      summary: 'Master the sender-message-receiver loop, reduce signal noise, and establish mutual understanding before speaking at length.',
      objectives: ['Identify physical, semantic, and emotional communication noise', 'Frame clear messages around shared purpose and listener needs'],
      difficulty: 'Beginner',
      estHours: 2.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-cm-1',
          phaseId: 'ph-cm-1',
          position: 1,
          title: 'Diagnose a Miscommunication Episode',
          description: 'Recall a recent workplace or personal misunderstanding and identify which barrier (semantic ambiguity, assumption, timing, or channel mismatch) caused it.',
          estMinutes: 20,
          instructions: 'Write a 3-sentence rewrite showing how upfront clarity would have prevented it.',
          expectedOutput: 'Identified barrier + clearer opening phrasing.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-cm-1-1',
          position: 1,
          title: 'The Communication Loop & Reducing Noise',
          introduction: 'Communication is not what you intended to say—it is what your listener actually understood and acted upon.',
          objectives: ['Map Sender -> Encoding -> Channel -> Decoding -> Feedback', 'Confirm comprehension without sounding patronising'],
          estMinutes: 25,
          blocks: [
            { id: 'cm11-1', type: 'heading', text: 'Meaning Lives in the Receiver’s Understanding' },
            { id: 'cm11-2', type: 'paragraph', text: 'Every message passes through technical or psychological noise—jargon, rushed context, fatigue, or mismatched expectations. Closing the loop with one simple question ("What questions or gaps stand out on your side?") turns one-way broadcasting into real alignment.' },
            {
              id: 'cm11-3',
              type: 'knowledge_check',
              prompt: 'When is a spoken briefing truly complete?',
              options: ['The instant you finish reading your slides', 'Once you have verified mutual understanding and agreed next steps', 'When nobody interrupts'],
              correctIndex: null,
              explanation: 'Silence can signal confusion or disengagement—closing the feedback loop confirms real clarity.',
            },
          ],
          summary: 'Focus on listener comprehension rather than how fluent your script sounds to yourself.',
          takeaways: ['State your goal in the first 15 seconds', 'Replace "Does that make sense?" with "What would you adjust?"'],
          furtherReading: [
            { title: 'MindTools: Communication Skills Overview', url: 'https://www.mindtools.com/page8.html' },
          ],
        }),
        buildLesson({
          id: 'les-cm-1-2',
          position: 2,
          title: 'Active Listening & Clarifying Prompts',
          introduction: 'Strong speakers are perceptive listeners who adapt in real time rather than lecturing blindly.',
          objectives: ['Practise paraphrasing and summarising before replying', 'Notice unspoken concerns during Q&A'],
          estMinutes: 20,
          blocks: [
            { id: 'cm12-1', type: 'steps', title: '3-Step Active Listening Loop', items: ['Listen fully without scripting your rebuttal mid-sentence.', 'Paraphrase the core point concisely ("So the main risk is timeline slip in Week 3?").', 'Confirm before proposing your response.'] },
          ],
          summary: 'Paraphrasing builds instant rapport and prevents solving the wrong question.',
          takeaways: ['Pause 1–2 seconds before answering hard questions', 'Reflect intent calmly before defending your position'],
          furtherReading: [
            { title: 'HBR: How to Become a Better Listener', url: 'https://hbr.org/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-cm-2',
      position: 2,
      title: 'Effective Verbal Communication',
      summary: 'Sharpen vocal clarity, deliberate pacing, intentional pauses, plain language, and filler-word reduction.',
      objectives: ['Use 1-second silent pauses instead of "um" and "like" fillers', 'Vary pitch, volume, and pacing to highlight key takeaways'],
      difficulty: 'Beginner',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-cm-2',
          phaseId: 'ph-cm-2',
          position: 1,
          title: '60-Second Pause & Pacing Drill',
          description: 'Read a 120-word explanation aloud twice: first rushed, then pausing deliberately at every period and lowering speed slightly on the main point.',
          estMinutes: 20,
          instructions: 'Record a quick voice memo on your phone to hear where rushing or filler words sneak in.',
          expectedOutput: 'Self-notes identifying 2 words or phrases to slow down.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-cm-2-1',
          position: 1,
          title: 'Vocal Variety, Pacing, and the Power of the Pause',
          introduction: 'Monotone speed exhausts listeners; deliberate pauses give audiences half a second to absorb important claims.',
          objectives: ['Hit natural 130–150 words per minute clarity', 'Replace vocal fillers with silent pauses'],
          estMinutes: 25,
          blocks: [
            { id: 'cm21-1', type: 'definition', term: 'The Anchor Pause', meaning: 'A clean 1-to-2 second silence immediately before or after a crucial point, letting the room digest your message and signalling calm authority.' },
          ],
          summary: 'Silence feels longer inside your own head than it sounds to your audience—trust your pauses.',
          takeaways: ['Slow down 15% when nervous', 'Finish sentences downward rather than trailing into upward questioning tone'],
          furtherReading: [
            { title: 'Toastmasters: Vocal Variety Guide', url: 'https://www.toastmasters.org/resources/public-speaking-tips' },
          ],
        }),
        buildLesson({
          id: 'les-cm-2-2',
          position: 2,
          title: 'Plain Language, Concrete Stories, and Signposting',
          introduction: 'Spoken language must be simpler than written essays because listeners cannot re-read a convoluted sentence.',
          objectives: ['Cut abstract jargon into concrete imagery', 'Use clear verbal signposts ("First...", "Here is the catch...", "To wrap up...")'],
          estMinutes: 20,
          blocks: [
            { id: 'cm22-1', type: 'example', title: 'Written Essay vs Spoken Clarity', body: 'Dense: "We must synergise cross-functional communication efficiencies across quarterly touchpoints."\nClear: "If marketing and engineering meet for 15 minutes every Monday, we will catch launch blockers a week earlier."' },
          ],
          summary: 'Short sentences and explicit verbal signposts help listeners track your structure effortlessly.',
          takeaways: ['One main idea per spoken sentence', 'Tell listeners where you are going before jumping sections'],
          furtherReading: [
            { title: 'PlainLanguage.gov Principles', url: 'https://www.plainlanguage.gov/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-cm-3',
      position: 3,
      title: 'Non-verbal Communication',
      summary: 'Align posture, grounded stance, open hand gestures, eye contact, and camera framing with your spoken message.',
      objectives: ['Eliminate swaying and distracting nervous hand habits', 'Practise steady eye-contact zones in both live rooms and webcam calls'],
      difficulty: 'Beginner',
      estHours: 2.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-cm-3',
          phaseId: 'ph-cm-3',
          position: 1,
          title: 'Camera & Posture Framing Check',
          description: 'Set up your webcam or phone at eye level, stand or sit tall with visible upper-body gesture space, and record a 20-second silent check.',
          estMinutes: 20,
          instructions: 'Verify eye-level lens height, balanced shoulder posture, and calm neutral background.',
          expectedOutput: 'Framing checklist confirmation in activity notes.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-cm-3-1',
          position: 1,
          title: 'Grounded Stance, Eye Contact, and Open Gestures',
          introduction: 'When spoken words say "We are confident in this plan" while shoulders hunch and hands fidget, audiences trust the body language.',
          objectives: ['Stand balanced hip-width apart without pacing aimlessly', 'Use natural waist-to-chest gestures aligned with key numbers and contrasts'],
          estMinutes: 25,
          blocks: [
            { id: 'cm31-1', type: 'bullets', title: 'Practical Delivery Anchors', items: ['Plant both feet cleanly when delivering your opening and closing lines.', 'Hold eye contact for one complete phrase (3–4 seconds) per listener zone.', 'Keep gestures open and purposeful; return hands gently to rest rather than gripping pockets.'] },
          ],
          summary: 'Calm grounded posture automatically slows racing breath and projects quiet confidence.',
          takeaways: ['Pause nervous pacing during crucial takeaways', 'Gesture slightly higher on video calls so hands stay inside frame'],
          furtherReading: [
            { title: 'TED: Speaking Body Language Tips', url: 'https://ideas.ted.com/' },
          ],
        }),
        buildLesson({
          id: 'les-cm-3-2',
          position: 2,
          title: 'Virtual Presence & Webcam Eye Contact',
          introduction: 'On remote calls, looking directly into the camera lens—rather than your own corner preview—creates genuine connection.',
          objectives: ['Position lens at eye level with soft front lighting', 'Look at the camera lens during opening hooks and key asks'],
          estMinutes: 20,
          blocks: [
            { id: 'cm32-1', type: 'callout', title: 'The Sticky-Note Lens Trick', text: 'Stick a small paper arrow right beside your laptop webcam lens as a physical reminder of where your audience’s eyes are during key sentences.' },
          ],
          summary: 'Clean lighting, eye-level camera placement, and direct lens focus elevate virtual talks immediately.',
          takeaways: ['Face a window or soft front lamp rather than sitting backlit', 'Place cue cards just beneath the webcam so glancing barely moves your gaze'],
          furtherReading: [
            { title: 'Stanford Virtual Human Interaction Lab', url: 'https://vhil.stanford.edu/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-cm-4',
      position: 4,
      title: 'Audience Analysis',
      summary: 'Tailor depth, vocabulary, examples, and emotional framing to executive, technical, community, or client audiences.',
      objectives: ['Map audience knowledge level, primary concerns, and decision authority', 'Adapt one core topic cleanly for two starkly different audiences'],
      difficulty: 'Beginner',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-cm-4',
          phaseId: 'ph-cm-4',
          position: 1,
          title: 'Write Two Openers for One Topic',
          description: 'Take a single 2-minute talk idea and write one opening hook tailored to busy executives and another tailored to frontline peers.',
          estMinutes: 25,
          instructions: 'Focus on what each group cares about most in the first 20 seconds.',
          expectedOutput: '2 contrasting 40-word opening hooks.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-cm-4-1',
          position: 1,
          title: 'Understanding Knowledge Gaps, Stakes, and Motivations',
          introduction: 'A brilliant talk pitched at the wrong altitude loses the room in two minutes—too basic insults experts; too dense alienates beginners.',
          objectives: ['Complete a 4-question audience scan before outlining', 'Identify potential scepticism early'],
          estMinutes: 25,
          blocks: [
            {
              id: 'cm41-1',
              type: 'table',
              title: 'Pre-Talk Audience Matrix',
              headers: ['Question', 'Why It Changes Your Outline'],
              rows: [
                ['What do they already know?', 'Determines how much background to skip'],
                ['What keeps them up at night?', 'Determines your opening hook and stakes'],
                ['What might they doubt?', 'Determines which proof or counter-example to include'],
                ['What one action can they actually take?', 'Determines your closing ask'],
              ],
            },
          ],
          summary: 'Every minute invested in audience analysis cuts wasted background slides in half.',
          takeaways: ['Cut backstory that the audience already knows', 'Address top scepticism upfront rather than hoping nobody asks'],
          furtherReading: [
            { title: 'Toastmasters: Know Your Audience', url: 'https://www.toastmasters.org/' },
          ],
        }),
        buildLesson({
          id: 'les-cm-4-2',
          position: 2,
          title: 'Framing Technical or Niche Ideas for Broad Rooms',
          introduction: 'Real leadership requires translating specialist details into clear impact without dumbing down accuracy.',
          objectives: ['Use concrete analogies grounded in everyday life', 'Separate core insight from optional technical appendix details'],
          estMinutes: 20,
          blocks: [
            { id: 'cm42-1', type: 'paragraph', text: 'Lead with impact ("This saves support teams 6 hours a week"), prove it with one human example, and keep deep technical specs ready for Q&A.' },
          ],
          summary: 'Lead with human impact, then offer technical depth for those who ask.',
          takeaways: ['Analogy bridges unfamiliar concepts to familiar experience', 'Keep slide text minimal—you are the presentation, not the projector'],
          furtherReading: [
            { title: 'Duarte: Audience Empathy Mapping', url: 'https://www.duarte.com/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-cm-5',
      position: 5,
      title: 'Presentation Structure',
      summary: 'Architect talks using Rule of Three, strong opening hooks, logical signposts, and memorable conclusions.',
      objectives: ['Open without awkward throat-clearing ("Um, hi everyone, so today...")', 'Organise talks cleanly into Hook -> 3 Supporting Points -> Memorable Close'],
      difficulty: 'Intermediate',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-cm-5',
          phaseId: 'ph-cm-5',
          position: 1,
          title: 'Build Your Two-Minute Presentation Outline',
          description: 'Draft a crisp 2-minute talk outline (~260–300 words) featuring a 15-second hook, 3 core pillars with evidence, and a 20-second call-to-action close.',
          estMinutes: 30,
          instructions: 'Use bulleted cue keywords rather than a dense wall of full-sentence reading text.',
          expectedOutput: 'Structured 2-minute speech outline ready for rehearsal.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-cm-5-1',
          position: 1,
          title: 'Winning the First 15 Seconds & Rule of Three',
          introduction: 'Audiences decide whether to tune in within your first two sentences—never waste them reading your slide title.',
          objectives: ['Use four proven openers (surprising stat, brief story, vivid question, or bold contrast)', 'Group supporting arguments into 3 memorable chunks'],
          estMinutes: 25,
          blocks: [
            { id: 'cm51-1', type: 'bullets', title: 'Four High-Impact Opening Hooks', items: ['A concrete 1-sentence story ("Last Tuesday at 9am, three customers walked out...")', 'A surprising grounded metric', 'A sharp audience question raising tension', 'A crisp What-Is vs What-Could-Be contrast'] },
            {
              id: 'cm51-2',
              type: 'knowledge_check',
              prompt: 'Why does the "Rule of Three" work so reliably in spoken presentations?',
              options: ['Because audiences remember 3 clear clusters far better than 9 disconnected bullet points', 'Because microphones cut off after three points', 'Because slides require 3 pages'],
              correctIndex: null,
              explanation: 'Human working memory chunks short sets cleanly; three clear pillars give structure without overload.',
            },
          ],
          summary: 'Open cleanly with an authentic hook and organise the body into three crisp takeaways.',
          takeaways: ['Never start by apologising for nerves or poor slides', 'Use clear transitions between Point 1, Point 2, and Point 3'],
          furtherReading: [
            { title: 'TEDx Speaker Guide', url: 'https://www.ted.com/participate/organize-a-local-tedx-event/tedx-organizer-guide/speakers-program/prepare-your-speaker' },
          ],
        }),
        buildLesson({
          id: 'les-cm-5-2',
          position: 2,
          title: 'Designing Memorable Conclusions (No "That’s All I Have")',
          introduction: 'Ending with a limp "So yeah, thank you" erases momentum—land your closing takeaway cleanly and stop.',
          objectives: ['Tie your closing line back to your opening hook', 'Deliver a crisp final call-to-action or reflection before thanking the room'],
          estMinutes: 20,
          blocks: [
            { id: 'cm52-1', type: 'callout', title: 'Callback Closing Pattern', text: 'Revisit the story or question from your opening 15 seconds, state the single decision or action you want, pause 1 second, and end cleanly.' },
          ],
          summary: 'Plan your very last sentence verbatim so you finish with poise.',
          takeaways: ['Memorise your opening 2 lines and final 2 lines word-for-word', 'Stop talking cleanly once your closing line lands'],
          furtherReading: [
            { title: 'Carmine Gallo: Talk Like TED', url: 'https://www.carminegallo.com/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-cm-6',
      position: 6,
      title: 'Persuasive Communication',
      summary: 'Balance Ethos, Pathos, and Logos ethically, handle tough objections calmly, and pair stories with hard evidence.',
      objectives: ['Combine credibility (Ethos), human stakes (Pathos), and logic/data (Logos)', 'Respond constructively to sceptical questions using Acknowledge–Bridge–Evidence'],
      difficulty: 'Intermediate',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-cm-6',
          phaseId: 'ph-cm-6',
          position: 1,
          title: 'Build an Ethos–Pathos–Logos & Objection Response Card',
          description: 'For your 2-minute talk topic, document 1 credibility signal, 1 human story/example, 1 data proof point, and 1 calm response to a likely objection.',
          estMinutes: 25,
          instructions: 'Ensure every factual claim stays completely honest and verifiable.',
          expectedOutput: 'Persuasive balance sheet + 1 Acknowledge-Bridge-Evidence answer.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-cm-6-1',
          position: 1,
          title: 'Ethos, Pathos, and Logos in Modern Persuasion',
          introduction: 'Pure spreadsheets rarely move people to act; pure emotion feels hollow. Persuasive speaking weaves trust, human stakes, and evidence together.',
          objectives: ['Audit any pitch for missing trust, emotion, or evidence legs', 'Turn dry numbers into human-scale comparisons'],
          estMinutes: 25,
          blocks: [
            {
              id: 'cm61-1',
              type: 'table',
              title: 'Three Pillars of Ethical Persuasion',
              headers: ['Pillar', 'Question It Answers', 'Practical Example'],
              rows: [
                ['Ethos (Trust)', 'Why should we trust you?', 'Share direct hands-on experience or honest constraints'],
                ['Pathos (Stakes)', 'Why should we care today?', 'Tell a brief story about one real person affected'],
                ['Logos (Evidence)', 'Why does this actually work?', 'Show concrete before/after metrics or clear logic'],
              ],
            },
          ],
          summary: 'Make data vivid with human examples, and ground human stories in real evidence.',
          takeaways: ['Acknowledge counter-arguments honestly to boost Ethos', 'Never exaggerate claims—understatement feels far more credible'],
          furtherReading: [
            { title: 'Aristotle’s Rhetoric Overview', url: 'https://plato.stanford.edu/entries/aristotle-rhetoric/' },
          ],
        }),
        buildLesson({
          id: 'les-cm-6-2',
          position: 2,
          title: 'Handling Challenging Q&A Without Getting Defensive',
          introduction: 'Tough questions are a gift—they reveal exactly what stands between your audience and agreement.',
          objectives: ['Apply Acknowledge -> Answer -> Bridge cleanly', 'Say "I will verify and follow up" honestly when unsure'],
          estMinutes: 20,
          blocks: [
            { id: 'cm62-1', type: 'steps', title: 'Handling Hard Questions Calmly', items: ['Listen completely without interrupting.', 'Validate the question’s relevance ("That budget risk is important to test...").', 'Answer concisely in 2–3 sentences anchored to your core evidence.'] },
          ],
          summary: 'Calm curiosity during Q&A persuades undecided observers more than polished slides.',
          takeaways: ['Never invent statistics on the spot—commit to a follow-up instead', 'Keep answers under 45 seconds so Q&A stays conversational'],
          furtherReading: [
            { title: 'HBR: Handling Tough Questions in Presentations', url: 'https://hbr.org/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-cm-7',
      position: 7,
      title: 'Presentation Delivery',
      summary: 'Manage stage nerves physiologically, rehearse with timed cue cards rather than rote scripts, and recover smoothly.',
      objectives: ['Use box breathing and physical grounding prior to stepping on stage', 'Rehearse aloud against a strict 2-minute stopwatch using keyword cue cards'],
      difficulty: 'Intermediate',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-cm-7',
          phaseId: 'ph-cm-7',
          position: 1,
          title: 'Timed Dress Rehearsal with Keyword Cue Cards',
          description: 'Deliver your 2-minute presentation twice aloud against a timer using only 3–4 cue-card bullet keywords per section (no word-for-word reading).',
          estMinutes: 30,
          instructions: 'Target 1:50 to 2:10 duration with smooth transitions.',
          expectedOutput: 'Recorded rehearsal timings and 1 adjustment made between take 1 and take 2.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-cm-7-1',
          position: 1,
          title: 'Managing Nerves & Rehearsing Without Sounding Robotic',
          introduction: 'Adrenaline sharpens focus—you do not need zero butterflies, you just need steady breath and conversational familiarity.',
          objectives: ['Practise 4-4-4 breathing before speaking', 'Use keyword cue cards instead of reading verbatim scripts'],
          estMinutes: 25,
          blocks: [
            { id: 'cm71-1', type: 'paragraph', text: 'Memorising a full speech word-for-word sets a fragile trap: forget one word mid-paragraph and your brain freezes. Instead, memorise your outline sequence and key anchor phrases, then speak conversationally around them.' },
          ],
          summary: 'Conversational rehearsal with timed checkpoints creates resilient, natural delivery.',
          takeaways: ['Rehearse out loud standing up—silent reading in your head is always faster than speaking', 'Keep water nearby and pause to breathe if you lose your thread'],
          furtherReading: [
            { title: 'Toastmasters: Overcoming Nervousness', url: 'https://www.toastmasters.org/resources/public-speaking-tips' },
          ],
        }),
        buildLesson({
          id: 'les-cm-7-2',
          position: 2,
          title: 'Recording Clean Audio & Video Practice Takes',
          introduction: 'Reviewing a two-minute recording of yourself reveals habits—fast pacing, filler words, posture—invisible while speaking.',
          objectives: ['Set up clear microphone proximity and minimal room echo', 'Check audio levels and pacing across the full 2 minutes'],
          estMinutes: 20,
          blocks: [
            { id: 'cm72-1', type: 'bullets', title: 'Quick Home Recording Setup', items: ['Record in a quiet room with soft curtains or carpets to reduce echo.', 'Place phone/mic 25–40cm away slightly below chin height.', 'Wait 2 silent seconds before speaking and 2 seconds after finishing before stopping recording.'] },
          ],
          summary: 'Clean audio clarity makes even modest home recordings effortless to review and evaluate.',
          takeaways: ['Good audio matters more to listeners than 4K camera resolution', 'Leave 2 seconds of clean room silence at start and end'],
          furtherReading: [
            { title: 'NPR Training: Recording Clean Voice Audio', url: 'https://training.npr.org/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-cm-8',
      position: 8,
      title: 'Feedback and Improvement',
      summary: 'Conduct structured self-reviews across audio, visuals, and content, give constructive peer critiques, and iterate rapidly.',
      objectives: ['Audit a recorded talk separately for Audio-only, Video-muted, and Content flow', 'Turn raw critique into specific rehearsal adjustments'],
      difficulty: 'Intermediate',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-cm-8',
          phaseId: 'ph-cm-8',
          position: 1,
          title: 'Three-Pass Self-Critique on Your Practice Recording',
          description: 'Watch your practice take three times: (1) audio only (eyes closed), (2) muted video only, and (3) full playback with timing check.',
          estMinutes: 25,
          instructions: 'Write 2 concrete strengths and 2 targeted improvements for your final recording.',
          expectedOutput: 'Completed 3-pass reflection notes ready to refine your final submission.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-cm-8-1',
          position: 1,
          title: 'The Three-Pass Video Self-Review Technique',
          introduction: 'Watching yourself on video feels awkward at first—separating audio, body language, and structure keeps self-critique objective and kind.',
          objectives: ['Evaluate vocal pacing with eyes closed', 'Evaluate posture and gestures on mute', 'Verify structure and 2-minute timing'],
          estMinutes: 25,
          blocks: [
            { id: 'cm81-1', type: 'steps', title: 'Three-Pass Diagnostic Method', items: ['Pass 1 (Audio only): Listen for filler words, monotone stretches, and rushed endings.', 'Pass 2 (Muted video): Check posture, distracting fidgeting, and camera/audience focus.', 'Pass 3 (Full playback): Verify the 15-second hook, 3 core pillars, and clear closing CTA landed within ~2 minutes.'] },
          ],
          summary: 'Objective three-pass review turns vague self-consciousness into targeted vocal and visual growth.',
          takeaways: ['Notice what works well first before fixing habits', 'Fix one habit per rehearsal take rather than chasing perfection at once'],
          furtherReading: [
            { title: 'Toastmasters: Effective Evaluation', url: 'https://www.toastmasters.org/' },
          ],
        }),
        buildLesson({
          id: 'les-cm-8-2',
          position: 2,
          title: 'Giving & Receiving Constructive Speaking Feedback',
          introduction: 'Observation-based feedback ("At 0:45 your pause made the statistic pop") helps speakers far more than vague praise.',
          objectives: ['Give specific timestamped observations', 'Synthesise feedback into a repeatable personal rehearsal checklist'],
          estMinutes: 20,
          blocks: [
            { id: 'cm82-1', type: 'paragraph', text: 'Every polished speaker maintains a short personal pre-flight card: 3 strengths to trust and 1 focus habit for the current talk.' },
          ],
          summary: 'Deliberate reflection after every talk compounds speaking skill across your career.',
          takeaways: ['Anchor feedback to specific moments and impact on listeners', 'Archive outlines and reflections so progress stays measurable'],
          furtherReading: [
            { title: 'HBR: Feedback That Actually Helps', url: 'https://hbr.org/' },
          ],
        }),
      ],
    },
  ];

  const course = {
    id: courseId,
    skillId,
    associatedSkillIds,
    slug: 'communication-and-public-speaking',
    title: 'Communication and Public Speaking',
    description: 'Build clear everyday workplace communication and poised public speaking skills—covering active listening, vocal pacing, body language, persuasion, structure, delivery, and self-review.',
    targetAudience: 'Professionals, students, team leads, and founders preparing talks, pitches, and confident briefings.',
    difficulty: 'Beginner',
    estimatedDurationWeeks: 8,
    recommendedWeeklyHours: 4,
    recommendedSchedule: '1 module (2 lessons + 1 speaking drill) per week',
    prerequisites: ['No prior public speaking experience required'],
    thumbnailUrl: COURSE_THUMBNAILS['communication-and-public-speaking'] || '',
    authorName: 'Kord Communication Lab',
    publicationStatus: 'published',
    version: 1,
    createdAt: now,
    updatedAt: now,
    position: 1,
    outcomes: [
      'Structure spoken talks and updates around audience priorities and the Rule of Three',
      'Control vocal pacing, intentional anchor pauses, and grounded non-verbal presence',
      'Weave Ethos, Pathos, and Logos ethically while handling Q&A calmly',
      'Deliver, record, and critique a structured 2-minute presentation with reflection',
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
    id: 'quiz-cm-1',
    skillId,
    courseId,
    phaseId: 'ph-cm-4',
    quizType: 'phase',
    title: 'Communication, Delivery & Audience Assessment',
    description: 'Assess active listening, vocal pacing, non-verbal framing, and audience analysis principles.',
    passPercent: 70,
    timeLimitMinutes: 15,
    maxAttempts: 5,
    questions: [
      {
        id: 'q-cm-1-1',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'What is the most effective replacement for filler words ("um", "uh", "like") during a talk?',
        options: ['Speaking twice as fast', 'A calm 1-second silent pause', 'Reading a script word-for-word'],
        correctIndex: null,
        explanation: 'A brief silent pause sounds composed to listeners and helps you collect your next phrase cleanly.',
      },
      {
        id: 'q-cm-1-2',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'During a remote video presentation, where should you look while delivering your key opening hook and CTA?',
        options: ['Down at your notes', 'Directly at the camera lens', 'At your own thumbnail preview'],
        correctIndex: null,
        explanation: 'Looking directly at the lens simulates natural eye contact for remote listeners.',
      },
      {
        id: 'q-cm-1-3',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'What does active listening require before you offer your solution?',
        options: ['Preparing your rebuttal while the other person talks', 'Paraphrasing and confirming you understood their core constraint', 'Changing the topic quickly'],
        correctIndex: null,
        explanation: 'Confirming understanding prevents wasted solutions and builds immediate trust.',
      },
    ],
  });

  addAssessment({
    id: 'quiz-cm-2',
    skillId,
    courseId,
    phaseId: 'ph-cm-8',
    quizType: 'course_exam',
    title: 'Communication & Public Speaking Course Exam',
    description: 'Comprehensive exam covering presentation structure, persuasive framing, timed rehearsal, and three-pass self-review.',
    passPercent: 75,
    timeLimitMinutes: 20,
    maxAttempts: 4,
    questions: [
      {
        id: 'q-cm-2-1',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'Why are keyword cue cards preferred over a dense word-for-word manuscript during rehearsal?',
        options: ['They preserve natural conversational pacing and prevent freezing if one word slips', 'They are heavier to hold', 'They hide your outline'],
        correctIndex: null,
        explanation: 'Keyword anchors let you adapt naturally to your room without sounding recited.',
      },
      {
        id: 'q-cm-2-2',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'In the Ethos–Pathos–Logos model, what does Logos contribute?',
        options: ['Speaker attire', 'Clear logical reasoning and verifiable evidence', 'Hand gestures'],
        correctIndex: null,
        explanation: 'Logos grounds persuasion in logical argument and real evidence.',
      },
      {
        id: 'q-cm-2-3',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'What is the purpose of reviewing a practice video once with the sound muted?',
        options: ['To isolate posture, camera framing, and distracting body movement objectively', 'To count filler words', 'To verify microphone volume'],
        correctIndex: null,
        explanation: 'Watching on mute spotlights visual habits without distraction from spoken content.',
      },
    ],
  });

  const challenge = {
    id: 'chal-cm-capstone',
    skillId,
    courseId,
    phaseId: 'ph-cm-8',
    title: 'Final Practical Project: Record a Structured Two-Minute Presentation with Outline and Reflection',
    brief: 'Prepare and record an original 2-minute presentation (~1:45–2:15) on a topic relevant to your career or community, and submit your recording alongside your speech outline and 3-pass self-reflection.',
    instructions: 'Deliver a clear 15-second hook, 3 structured main points, and a deliberate closing call-to-action. Upload an audio or video recording (or private/unlisted video URL) plus paste your keyword outline and written reflection covering strengths and next rehearsal goals.',
    expectedDeliverables: [
      '2-minute audio or video recording (MP4, WebM, MP3, WAV, M4A, or hosted link)',
      'Structured presentation outline (Hook, 3 Pillars, Closing CTA)',
      'Written 3-pass reflection evaluating vocal pacing, non-verbal delivery, and audience clarity',
    ],
    allowedEvidenceTypes: ['audio', 'video', 'project_url', 'file', 'written'],
    allowedMimeTypes: [
      'video/mp4',
      'video/webm',
      'video/quicktime',
      'audio/mpeg',
      'audio/wav',
      'audio/mp4',
      'audio/webm',
      'audio/ogg',
      'application/pdf',
    ],
    maxFileSizeMb: 50,
    isRequired: true,
    submissionFormat: 'Audio/Video upload (MP4/WebM/MP3/WAV, max 50 MB) or presentation link + written outline & reflection',
    deliverableHint: 'Attach your 2-minute audio/video file (or unlisted video link) and include your outline & reflection in the text boxes below.',
    maxScore: 25,
    passingScore: 18,
    rubric: [
      { id: 'r1', label: 'Presentation Structure & Timing', description: 'Crisp opening hook, 3 clear pillars, strong closing CTA, ~2 minutes total.', maxPoints: 7, weightPercent: 28 },
      { id: 'r2', label: 'Vocal Clarity, Pacing & Pauses', description: 'Steady conversational speed, natural emphasis, minimal fillers, clean audio.', maxPoints: 6, weightPercent: 24 },
      { id: 'r3', label: 'Presence & Audience Framing', description: 'Direct eye/camera engagement, grounded posture, and audience-relevant examples.', maxPoints: 6, weightPercent: 24 },
      { id: 'r4', label: 'Outline Quality & Honest Self-Reflection', description: 'Clean keyword outline paired with concrete 3-pass observations.', maxPoints: 6, weightPercent: 24 },
    ],
  };

  return { course, challenge };
}

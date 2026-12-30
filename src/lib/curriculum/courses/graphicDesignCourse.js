/**
 * Legacy curriculum seed data (test-only; not the live catalogue): graphicDesignCourse.js. Exports: buildGraphicDesignCourse.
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
export function buildGraphicDesignCourse({ buildLesson, buildActivity, addAssessment }) {
  const courseId = 'course-graphic-design-foundations';
  const skillId = 'skill-graphic-design';
  const associatedSkillIds = [
    'skill-graphic-design',
    'skill-visual-communication',
    'skill-brand-identity-design',
    'skill-canva-design',
  ];
  const now = '2026-10-02T09:00:00.000Z';

  const phases = [
    {
      id: 'ph-gd-1',
      position: 1,
      title: 'Introduction to Graphic Design',
      summary: 'Understand graphic design as structured visual problem-solving across print, editorial, branding, and digital media.',
      objectives: ['Differentiate artistic expression from goal-driven visual communication', 'Deconstruct a creative brief into audience, message, and format constraints'],
      difficulty: 'Beginner',
      estHours: 2.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-gd-1',
          phaseId: 'ph-gd-1',
          position: 1,
          title: 'Visual Brief Audit & Tear-Sheet Critique',
          description: 'Select one printed flyer or event poster you encounter this week and identify its primary message, secondary callout, and target audience.',
          estMinutes: 25,
          instructions: 'Write 3 bullets: what grabs attention first, what action is requested, and one visual improvement.',
          expectedOutput: 'Structured 3-point design critique saved in notes.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-gd-1-1',
          position: 1,
          title: 'Visual Communication vs Decoration',
          introduction: 'Graphic design exists to clarify ideas, guide attention, and prompt human action—not simply to fill empty space with ornaments.',
          objectives: ['Explain the purpose of visual communication across print and screen', 'Identify the three questions every design brief must answer'],
          estMinutes: 25,
          blocks: [
            { id: 'gd11-1', type: 'heading', text: 'Designing With Intent' },
            { id: 'gd11-2', type: 'paragraph', text: 'Before picking colours or software, a designer clarifies who the viewer is, what single takeaway must land within three seconds, and what medium will carry the work (print A5 flyer, 1080x1350 social post, or wide web banner).' },
            { id: 'gd11-3', type: 'definition', term: 'The Three-Second Read', meaning: 'The instant visual scan in which a viewer recognises who is speaking, what is being offered, and where to act next.' },
            {
              id: 'gd11-4',
              type: 'knowledge_check',
              prompt: 'What is the very first step before choosing fonts or colours for a promotional flyer?',
              options: ['Download decorative icons', 'Clarify the audience, single core message, and physical format', 'Apply drop shadows to every heading'],
              correctIndex: null,
              explanation: 'Brief clarity drives every typographic, colour, and layout decision downstream.',
            },
          ],
          summary: 'Strong graphic design solves a communication problem clearly before adding visual flair.',
          takeaways: ['Every element on a canvas must earn its place', 'Define audience + core message + format before sketching'],
          furtherReading: [
            { title: 'Interaction Design Foundation: Visual Design Basics', url: 'https://www.interaction-design.org/literature/topics/graphic-design' },
          ],
        }),
        buildLesson({
          id: 'les-gd-1-2',
          position: 2,
          title: 'From Thumbnail Sketches to Vector Concepts',
          introduction: 'Rapid paper thumbnail sketches protect you from getting locked into your first weak software layout.',
          objectives: ['Sketch 4–6 distinct layout thumbnails in under 10 minutes', 'Test hierarchy at small scale before opening a digital tool'],
          estMinutes: 20,
          blocks: [
            { id: 'gd12-1', type: 'steps', title: '5-Minute Thumbnail Sprint', items: ['Draw six small 4cm boxes on paper.', 'Block headline, focal visual, date/venue, and CTA using simple rectangles and thick bars.', 'Pick the two strongest compositions with clearest contrast and breathing room.'] },
          ],
          summary: 'Small-scale thumbnailing exposes weak focal hierarchy instantly.',
          takeaways: ['Never skip rough layout exploration', 'Squint test: if major blocks blur into one grey smudge, increase scale contrast'],
          furtherReading: [
            { title: 'AIGA: Design Process Fundamentals', url: 'https://www.aiga.org/resources' },
          ],
        }),
      ],
    },
    {
      id: 'ph-gd-2',
      position: 2,
      title: 'Elements of Design',
      summary: 'Master line, shape, form, texture, space, and scale contrast to direct the viewer’s eye intentionally.',
      objectives: ['Use positive and negative space actively rather than crowding corners', 'Combine geometric and organic shapes with deliberate scale contrast'],
      difficulty: 'Beginner',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-gd-2',
          phaseId: 'ph-gd-2',
          position: 1,
          title: 'Negative Space & Scale Contrast Study',
          description: 'Draft two versions of an event announcement card: one cluttered, and one refined using generous whitespace and a 3:1 headline-to-body scale ratio.',
          estMinutes: 30,
          instructions: 'Leave at least 30% open negative space around your primary focal area.',
          expectedOutput: 'Short comparison note describing how whitespace changed readability.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-gd-2-1',
          position: 1,
          title: 'Line, Shape, Scale, and Visual Weight',
          introduction: 'Visual weight determines where a viewer looks first, second, and third across any canvas.',
          objectives: ['Identify how size, darkness, isolation, and shape create weight', 'Use directional lines and containers sparingly'],
          estMinutes: 25,
          blocks: [
            { id: 'gd21-1', type: 'paragraph', text: 'Large dark elements carry heavy visual weight; small light elements carry less. Placing a bold geometric headline beside calm open paper draws instant attention without needing neon stickers or loud arrows.' },
            { id: 'gd21-2', type: 'bullets', title: 'Six Core Elements', items: ['Line: guides movement and separates sections subtly', 'Shape: geometric precision vs organic warmth', 'Scale: contrast between hero elements and quiet details', 'Space: active breathing room that frames subject matter', 'Texture: subtle paper grain or tactile surface depth', 'Value: lightness-to-darkness range creating legibility'] },
          ],
          summary: 'Contrast in scale and value establishes effortless visual order.',
          takeaways: ['Scale contrast beats uniform medium-sized blocks', 'Hairline dividers whisper; generous margins breathe'],
          furtherReading: [
            { title: 'Canva Design School: Elements of Design', url: 'https://www.canva.com/learn/design-elements-principles/' },
          ],
        }),
        buildLesson({
          id: 'les-gd-2-2',
          position: 2,
          title: 'Mastering Negative Space (Whitespace)',
          introduction: 'Whitespace is not wasted empty paper—it is an active structural element that creates focus, elegance, and calm comprehension.',
          objectives: ['Distinguish macro whitespace (outer margins) from micro whitespace (line and card spacing)', 'Eliminate decorative clutter competing with the main CTA'],
          estMinutes: 20,
          blocks: [
            { id: 'gd22-1', type: 'callout', title: 'Resist Filling Every Corner', text: 'Crowding text right up to the page edges makes flyers look cheap and hard to scan. Increase outer page margins before shrinking body copy.' },
          ],
          summary: 'Generous margins and clear groupings communicate confidence and professionalism.',
          takeaways: ['Outer padding should always exceed or equal inner item spacing', 'Group related details closely (Proximity) and separate unrelated groups'],
          furtherReading: [
            { title: 'Laws of UX: Law of Proximity', url: 'https://lawsofux.com/law-of-proximity/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-gd-3',
      position: 3,
      title: 'Colour Theory',
      summary: 'Apply hue, saturation, value, colour harmonies, 60-30-10 ratios, and accessible contrast in RGB and CMYK.',
      objectives: [
        'Build disciplined 60-30-10 colour systems (canvas, structure, focal accent)',
        'Distinguish RGB screen colour from CMYK ink colour and verify WCAG text legibility',
      ],
      difficulty: 'Beginner',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-gd-3',
          phaseId: 'ph-gd-3',
          position: 1,
          title: 'Curate a 3-Swatch 60-30-10 Palette with Contrast Check',
          description: 'Select one dominant neutral background (60%), one structural surface/text tone (30%), and one focal accent (10%), verifying >= 4.5:1 text contrast.',
          estMinutes: 25,
          instructions: 'Record hex values plus planned CMYK print adjustments.',
          expectedOutput: '3-swatch palette table with verified foreground/background contrast ratios.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-gd-3-1',
          position: 1,
          title: 'Hue, Value, Saturation & the 60-30-10 Palette Rule',
          introduction: 'Amateur designs fail most often from using five competing saturated colours at equal brightness.',
          objectives: ['Control saturation vs value cleanly', 'Apply 60% neutral canvas, 30% structural tone, 10% accent discipline'],
          estMinutes: 25,
          blocks: [
            {
              id: 'gd31-1',
              type: 'table',
              title: 'The 60-30-10 Colour Allocation Model',
              headers: ['Share', 'Role', 'Typical Selection'],
              rows: [
                ['60%', 'Dominant canvas', 'Crisp off-white, warm cream, or deep slate'],
                ['30%', 'Structural framing & typography', 'Charcoal ink, muted slate, light surface cards'],
                ['10%', 'High-intent focal accent', 'One vibrant cobalt, terracotta, or emerald CTA/highlight'],
              ],
            },
            {
              id: 'gd31-2',
              type: 'knowledge_check',
              prompt: 'Why should bright accent colours be limited to ~10% of a composition?',
              options: ['Because printers run out of ink', 'So focal actions stand out immediately against calm neutrals', 'Because browsers block more than two colours'],
              correctIndex: null,
              explanation: 'When everything is bright and loud, nothing stands out. Restraint creates focal power.',
            },
          ],
          summary: 'Restrained palettes make focal accents unmistakable and keep text calm to read.',
          takeaways: ['Neutralise 60% of the canvas so your 10% accent pops', 'Check value contrast in grayscale to confirm hierarchy'],
          furtherReading: [
            { title: 'WebAIM Contrast Checker', url: 'https://webaim.org/resources/contrastchecker/' },
          ],
        }),
        buildLesson({
          id: 'les-gd-3-2',
          position: 2,
          title: 'RGB vs CMYK & Accessible Print Contrast',
          introduction: 'Colours emit light on screens (RGB) but absorb light on physical paper ink (CMYK).',
          objectives: ['Convert neon RGB screen expectations safely to printable CMYK gamuts', 'Test colour-blindness resilience without relying on hue alone'],
          estMinutes: 25,
          blocks: [
            { id: 'gd32-1', type: 'definition', term: 'RGB vs CMYK', meaning: 'RGB (Red, Green, Blue) is additive light for monitors and phones. CMYK (Cyan, Magenta, Yellow, Key/Black) is subtractive ink used by offset and digital presses.' },
          ],
          summary: 'Always proof print colours cleanly and ensure text legibility survives poor lighting and colour vision differences.',
          takeaways: ['Neon RGB greens/blues dull when printed in CMYK—test soft-proofs early', 'Avoid light grey text smaller than 10pt on tinted paper'],
          furtherReading: [
            { title: 'Adobe: RGB vs CMYK Color Modes', url: 'https://www.adobe.com/creativecloud/design/discover/rgb-vs-cmyk.html' },
          ],
        }),
      ],
    },
    {
      id: 'ph-gd-4',
      position: 4,
      title: 'Typography',
      summary: 'Select complementary typeface pairings, build clear modular type scales, and control tracking, leading, and alignment.',
      objectives: [
        'Pair at most two complementary font families (Display + Body)',
        'Set readable line-height (leading), letter-spacing (tracking), and left-aligned rags',
      ],
      difficulty: 'Beginner',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-gd-4',
          phaseId: 'ph-gd-4',
          position: 1,
          title: 'Design a 3-Level Typographic Specimen Sheet',
          description: 'Combine one expressive Display heading typeface with a neutral readable Body font across H1, Subhead, Body, and Metadata sizes.',
          estMinutes: 30,
          instructions: 'Keep line lengths between 45–75 characters and avoid centred multi-line body paragraphs.',
          expectedOutput: 'Documented font pairing with exact sizes, weights, and line heights.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-gd-4-1',
          position: 1,
          title: 'Type Classifications & Confident Font Pairing',
          introduction: 'Typography carries 80% of the tone and clarity in flyers, posters, websites, and editorial layouts.',
          objectives: ['Distinguish Serif, Sans-Serif, Display, and Monospace categories', 'Pair two distinct fonts cleanly without clashing'],
          estMinutes: 25,
          blocks: [
            { id: 'gd41-1', type: 'paragraph', text: 'Effective pairing relies on clear contrast plus shared proportions: for example, pairing an authoritative editorial serif headline (Playfair Display or Fraunces) with a clean humanist sans body (DM Sans or Plus Jakarta Sans), or using a single versatile family in two deliberate weights (700 Bold + 400 Regular).' },
            { id: 'gd41-2', type: 'callout', title: 'Maximum Two Fonts Rule', text: 'Never mix three or four display fonts on one flyer. Stick to 1–2 font families and create hierarchy through size, weight, and spacing.' },
          ],
          summary: 'Limit font families to two and let size contrast do the heavy lifting.',
          takeaways: ['Pair contrasting voices—never two nearly identical sans-serifs', 'Reserve novelty display fonts strictly for short 2–5 word headlines'],
          furtherReading: [
            { title: 'Google Fonts Knowledge: Typography', url: 'https://fonts.google.com/knowledge' },
          ],
        }),
        buildLesson({
          id: 'les-gd-4-2',
          position: 2,
          title: 'Leading, Tracking, Kerning, and Alignment',
          introduction: 'Small spacing adjustments distinguish hurried amateur layouts from crisp editorial typography.',
          objectives: ['Tighten display headline leading (1.05–1.15) while keeping body leading airy (1.45–1.6)', 'Left-align multi-line body copy for effortless scanning'],
          estMinutes: 25,
          blocks: [
            { id: 'gd42-1', type: 'definition', term: 'Leading vs Tracking', meaning: 'Leading is vertical distance between baselines of text; tracking is uniform horizontal spacing across a group of characters.' },
          ],
          summary: 'Tighten big headlines slightly, give body paragraphs room to breathe, and prefer clean left alignment.',
          takeaways: ['Never apply heavy positive letter-spacing to lowercase body text', 'Left-aligned text anchors the reader’s eye reliably on every new line'],
          furtherReading: [
            { title: 'Practical Typography: Line Spacing', url: 'https://practicaltypography.com/line-spacing.html' },
          ],
        }),
      ],
    },
    {
      id: 'ph-gd-5',
      position: 5,
      title: 'Layout and Composition',
      summary: 'Construct Swiss grid columns, visual hierarchy paths, balanced alignments, and clean page proportions.',
      objectives: [
        'Use modular column grids and consistent margin gutters',
        'Guide eye flow intentionally using Z-pattern or F-pattern focal anchors',
      ],
      difficulty: 'Intermediate',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-gd-5',
          phaseId: 'ph-gd-5',
          position: 1,
          title: 'Rebuild a Cluttered Flyer Onto a 6-Column Grid',
          description: 'Plan a 6-column or 12-column grid with uniform outer margins and align every headline, image edge, and venue detail block onto grid lines.',
          estMinutes: 30,
          instructions: 'Verify zero stray floating elements sit off-grid without intentional reason.',
          expectedOutput: 'Grid specification and alignment notes.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-gd-5-1',
          position: 1,
          title: 'Grid Systems, Columns, and Alignment Discipline',
          introduction: 'Grids create invisible architecture so diverse photographs, headlines, and event times feel effortlessly unified.',
          objectives: ['Set up symmetrical margins and 4/6/12-column grids', 'Align disparate elements along shared vertical axes'],
          estMinutes: 25,
          blocks: [
            { id: 'gd51-1', type: 'paragraph', text: 'Every item you place on a page should align with at least one other item on the canvas. Shared left edges create calm structural rhythm even when visual styles vary.' },
          ],
          summary: 'Invisible grid lines make layouts look crisp before the viewer even notices why.',
          takeaways: ['Match outer page margin width across all four sides (or generous bottom)', 'Snap images and text blocks cleanly to column tracks'],
          furtherReading: [
            { title: 'Design Systems Handbook: Layout & Grids', url: 'https://www.designbetter.co/design-systems-handbook' },
          ],
        }),
        buildLesson({
          id: 'les-gd-5-2',
          position: 2,
          title: 'Visual Hierarchy & Focal Entry Points',
          introduction: 'Hierarchy tells viewers what to read first, second, and third without conscious effort.',
          objectives: ['Establish clear primary, secondary, and tertiary reading levels', 'Avoid two rival focal points fighting at equal size'],
          estMinutes: 25,
          blocks: [
            { id: 'gd52-1', type: 'steps', title: 'Testing Hierarchy with the Five-Foot Rule', items: ['Step back 5 feet (or zoom out to 25%).', 'Verify the main headline and key visual still dominate.', 'Check that date/offer details read cleanly at medium zoom.', 'Ensure supporting fine print stays neatly grouped at the footer.'] },
          ],
          summary: 'A single clear hero anchor makes every promotional piece dramatically easier to scan.',
          takeaways: ['One hero visual or bold headline beats three competing banners', 'Group action details (date, venue, URL/QR) near the bottom-right exit point'],
          furtherReading: [
            { title: 'Nielsen Norman Group: Visual Hierarchy', url: 'https://www.nngroup.com/articles/visual-hierarchy-ux-definition/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-gd-6',
      position: 6,
      title: 'Branding Fundamentals',
      summary: 'Connect brand positioning, tone, logo lockups, and mini style guides across customer touchpoints.',
      objectives: ['Articulate brand personality traits before sketching marks', 'Assemble a cohesive mini brand kit (logo safe space, palette, typography)'],
      difficulty: 'Intermediate',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-gd-6',
          phaseId: 'ph-gd-6',
          position: 1,
          title: 'Author a 1-Page Fictional Business Brand Sheet',
          description: 'Invent a fictional business (bakery, bike repair studio, bookstore, or design workshop) with name, tagline, 3 tone adjectives, 2 fonts, and 3 colours.',
          estMinutes: 30,
          instructions: 'Use this exact fictional business later for your final promotional flyer project.',
          expectedOutput: 'Brand sheet outlining audience, tone, fonts, and hex/CMYK palette.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-gd-6-1',
          position: 1,
          title: 'Brand Positioning, Voice, and Visual Consistency',
          introduction: 'A brand is not just a logo—it is the consistent impression created across every flyer, storefront, website, and packaging box.',
          objectives: ['Translate 3 brand values into concrete font and colour choices', 'Maintain visual recognition across multiple deliverables'],
          estMinutes: 25,
          blocks: [
            { id: 'gd61-1', type: 'example', title: 'Translating Positioning Into Visual Decisions', body: 'A neighbourhood organic roastery ("Warm, Craft, Honest") chooses earthy unbleached cream paper, classic serif display type, and warm terracotta accents—never sterile neon gradients.' },
          ],
          summary: 'Cohesive visual choices make small brands look trustworthy and memorable immediately.',
          takeaways: ['Logo + typography + colour + photography tone work as one system', 'Document clear-space rules around logos so they never crowd adjacent edges'],
          furtherReading: [
            { title: 'Figma Learn: Brand Identity Guide', url: 'https://www.figma.com/resource-library/what-is-brand-identity/' },
          ],
        }),
        buildLesson({
          id: 'les-gd-6-2',
          position: 2,
          title: 'Building Practical Mini Brand Guidelines',
          introduction: 'Even a simple 1-page brand sheet prevents mismatched fonts and off-brand hues across marketing campaigns.',
          objectives: ['Define primary/secondary logo usage rules', 'Specify exact typography hierarchy and colour ratios'],
          estMinutes: 20,
          blocks: [
            { id: 'gd62-1', type: 'bullets', title: 'Checklist for a 1-Page Brand Kit', items: ['Primary horizontal & stacked mark variants', 'Primary 60-30-10 colour hex + CMYK values', 'Display & body font names with size ratios', 'Do/Don’t rules (no stretching, no low-contrast overlays)'] },
          ],
          summary: 'Mini style guides turn one-off designs into repeatable brand systems.',
          takeaways: ['Never stretch or distort a logo aspect ratio', 'Always keep light/dark versions of marks ready'],
          furtherReading: [
            { title: 'Canva: Brand Kit Essentials', url: 'https://www.canva.com/learn/brand-guidelines/' },
          ],
        }),
      ],
    },
    {
      id: 'ph-gd-7',
      position: 7,
      title: 'Digital Design Tools',
      summary: 'Work cleanly with vector shapes vs raster pixels, layers, reusable styles, and non-destructive editing workflows.',
      objectives: [
        'Choose vector graphics (SVG/PDF) for logos/type and high-res raster (PNG/JPG) for photos',
        'Organise named layers, frames, and reusable colour/text styles',
      ],
      difficulty: 'Intermediate',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-gd-7',
          phaseId: 'ph-gd-7',
          position: 1,
          title: 'Build a Layered Digital Template in Figma, Canva, or Affinity',
          description: 'Set up an A5 or Letter flyer artboard with 3mm bleed guides, named layer groups (Background, Visual, Copy, Footer), and reusable colour/text styles.',
          estMinutes: 30,
          instructions: 'Verify all text uses shared styles and photos sit inside clean masked frames.',
          expectedOutput: 'Confirmation of structured layer hierarchy and bleed setup.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-gd-7-1',
          position: 1,
          title: 'Vector vs Raster Graphics & Resolution (DPI/PPI)',
          introduction: 'Understanding mathematical vectors versus pixel grids prevents blurry printed flyers and giant bloated web exports.',
          objectives: ['Distinguish resolution-independent vector art from 300 DPI print rasters', 'Avoid upscaling low-resolution web thumbnails for print'],
          estMinutes: 25,
          blocks: [
            {
              id: 'gd71-1',
              type: 'table',
              title: 'Vector vs Raster Quick Reference',
              headers: ['Format Type', 'How Stored', 'Best Use Case'],
              rows: [
                ['Vector (SVG, AI, PDF)', 'Mathematical paths and curves', 'Logos, icons, typography, scalable print layouts'],
                ['Raster (PNG, JPG, WebP)', 'Fixed grid of coloured pixels', 'Photography and complex painterly textures (300 DPI for print, 72–144 PPI for screen)'],
              ],
            },
          ],
          summary: 'Keep logos and text crisp as vectors; ensure embedded photographs have sufficient pixel resolution.',
          takeaways: ['Print photos require 300 DPI at physical output size', 'Never rasterise flyer typography unnecessarily before export'],
          furtherReading: [
            { title: 'Adobe: Vector vs Raster Files', url: 'https://www.adobe.com/creativecloud/file-types/image/comparison/raster-vs-vector.html' },
          ],
        }),
        buildLesson({
          id: 'les-gd-7-2',
          position: 2,
          title: 'Layer Hygiene, Styles, and Non-Destructive Workflows',
          introduction: 'Cleanly named groups and shared styles let you revise client colours or event dates in seconds instead of hunting through 80 unnamed layers.',
          objectives: ['Name layer groups semantically', 'Use frames, masks, and reusable text/colour styles'],
          estMinutes: 20,
          blocks: [
            { id: 'gd72-1', type: 'paragraph', text: 'Group elements by reading zone (Header Mark, Hero Visual, Event Details, CTA Footer) and mask photographs inside frames rather than cropping destructively.' },
          ],
          summary: 'Structured layers and reusable styles accelerate feedback revisions.',
          takeaways: ['Mask photos non-destructively inside containers', 'Lock background guides before moving foreground text'],
          furtherReading: [
            { title: 'Figma Help: Masks and Frames', url: 'https://help.figma.com/hc/en-us/articles/360040450253-Masks' },
          ],
        }),
      ],
    },
    {
      id: 'ph-gd-8',
      position: 8,
      title: 'Professional Design Production',
      summary: 'Prepare print-ready files (bleed, trim marks, safe zones), export crisp digital assets, and write client-ready design rationales.',
      objectives: [
        'Set 3mm bleed, trim safety margins, and outline/embed fonts properly',
        'Export both print PDF and high-res digital PNG/WebP variants cleanly',
      ],
      difficulty: 'Intermediate',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-gd-8',
          phaseId: 'ph-gd-8',
          position: 1,
          title: 'Pre-Press Flight Check & Export Verification',
          description: 'Inspect your finished promotional flyer at 100% zoom for spelling, alignment, 3mm bleed extension, and clean PDF/PNG export.',
          estMinutes: 25,
          instructions: 'Check spelling of all dates/addresses twice and confirm zero clipped edge text.',
          expectedOutput: 'Verified print-ready PDF and crisp PNG export ready for capstone submission.',
        }),
      ],
      lessons: [
        buildLesson({
          id: 'les-gd-8-1',
          position: 1,
          title: 'Bleed, Trim Marks, Safe Margins, and Print Pre-Flight',
          introduction: 'Physical printing presses guillotine stacks of paper—bleed and safe zones prevent ugly white slivers or chopped headlines.',
          objectives: ['Extend edge-to-edge backgrounds 3mm beyond trim edge', 'Keep critical text at least 6–10mm inside the trim line'],
          estMinutes: 25,
          blocks: [
            { id: 'gd81-1', type: 'definition', term: 'Bleed & Safe Zone', meaning: 'Bleed is extra background artwork (typically 3mm / 0.125in) extending past the final cut line. The Safe Zone keeps all text comfortably inside the trim line.' },
            {
              id: 'gd81-2',
              type: 'knowledge_check',
              prompt: 'Why must edge-to-edge background photos extend 3mm beyond the document trim border?',
              options: ['To make the file heavier', 'So slight paper cutting shifts never leave an unintended white border strip', 'To double image DPI'],
              correctIndex: null,
              explanation: 'Mechanical paper cutters vary by ~1mm; 3mm bleed guarantees clean edge-to-edge ink after trimming.',
            },
          ],
          summary: 'Proper bleed, embedded fonts, and safe margins separate print-ready artwork from rejected press files.',
          takeaways: ['Always check 100% zoom before final export', 'Include crop marks and bleed for commercial print PDFs'],
          furtherReading: [
            { title: 'Printivity: What Is Bleed?', url: 'https://www.printivity.com/insights/what-is-bleed-in-printing/' },
          ],
        }),
        buildLesson({
          id: 'les-gd-8-2',
          position: 2,
          title: 'Export Formats & Presenting Your Design Rationale',
          introduction: 'Clients and stakeholders approve stronger work when you explain the audience, hierarchy, and colour choices behind your layout.',
          objectives: ['Select the right export format (PDF Print, PNG, JPG, SVG)', 'Summarise design decisions clearly in a 1-paragraph rationale'],
          estMinutes: 20,
          blocks: [
            { id: 'gd82-1', type: 'steps', title: 'Presenting Work Professionally', items: ['State the business goal and audience first.', 'Explain how typography scale guides the 3-second read.', 'Explain why your 60-30-10 palette reinforces brand mood and contrast.'] },
          ],
          summary: 'Export cleanly for both physical and screen contexts, and articulate your visual reasoning clearly.',
          takeaways: ['Use PNG/WebP for crisp digital UI graphics and PDF for print', 'Tie visual choices back to audience readability and business goal'],
          furtherReading: [
            { title: 'NN/g: Presenting Design Work', url: 'https://www.nngroup.com/articles/presenting-design/' },
          ],
        }),
      ],
    },
  ];

  const course = {
    id: courseId,
    skillId,
    associatedSkillIds,
    slug: 'graphic-design-foundations',
    title: 'Graphic Design Foundations',
    description: 'Develop practical mastery in visual elements, colour theory, typography, grid composition, branding systems, digital tools, and print-ready production.',
    targetAudience: 'Beginners, content creators, and marketers creating crisp print and digital visuals.',
    difficulty: 'Beginner',
    estimatedDurationWeeks: 8,
    recommendedWeeklyHours: 4.5,
    recommendedSchedule: '1 module (2 lessons + 1 studio exercise) per week',
    prerequisites: ['Access to any free or desktop design editor (Figma, Canva, Inkscape, or Affinity)'],
    thumbnailUrl: COURSE_THUMBNAILS['graphic-design-foundations'] || '',
    authorName: 'Kord Visual Design Studio',
    publicationStatus: 'published',
    version: 1,
    createdAt: now,
    updatedAt: now,
    position: 1,
    outcomes: [
      'Apply positive/negative space, scale contrast, and focal hierarchy deliberately',
      'Build accessible 60-30-10 colour systems across RGB and CMYK workflows',
      'Pair complementary typefaces with disciplined leading, tracking, and grid alignment',
      'Produce and export a print-ready promotional flyer grounded in a coherent brand sheet',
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
    id: 'quiz-gd-1',
    skillId,
    courseId,
    phaseId: 'ph-gd-4',
    quizType: 'phase',
    title: 'Design Elements, Colour & Typography Assessment',
    description: 'Test understanding of whitespace, 60-30-10 colour harmony, RGB vs CMYK, and typographic hierarchy.',
    passPercent: 70,
    timeLimitMinutes: 15,
    maxAttempts: 5,
    questions: [
      {
        id: 'q-gd-1-1',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'Under the 60-30-10 colour system, what does the 60% allocation typically represent?',
        options: ['Bright CTA buttons', 'Calm dominant neutral canvas', 'Small metadata labels'],
        correctIndex: null,
        explanation: '60% calm neutral backdrop lets the 30% structural tones and 10% focal accent guide attention clearly.',
      },
      {
        id: 'q-gd-1-2',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'Which alignment is generally easiest to scan for multi-line body paragraphs?',
        options: ['Left-aligned', 'Centred on every line', 'Widely justified with uneven gaps'],
        correctIndex: null,
        explanation: 'Left alignment gives the reader’s eye a consistent starting edge on every line.',
      },
      {
        id: 'q-gd-1-3',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'Why should promotional flyers convert or verify colours for CMYK before commercial offset printing?',
        options: ['Ink absorbs light differently than glowing monitor pixels', 'Monitors cannot display black ink', 'CMYK increases font count'],
        correctIndex: null,
        explanation: 'Bright additive RGB hues (especially neon greens/blues) shift duller in subtractive CMYK ink.',
      },
    ],
  });

  addAssessment({
    id: 'quiz-gd-2',
    skillId,
    courseId,
    phaseId: 'ph-gd-8',
    quizType: 'course_exam',
    title: 'Graphic Design Foundations Course Exam',
    description: 'Comprehensive exam covering layout grids, brand consistency, vector vs raster formats, and print production.',
    passPercent: 75,
    timeLimitMinutes: 20,
    maxAttempts: 4,
    questions: [
      {
        id: 'q-gd-2-1',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'Which file format stays razor-sharp at both business-card size and billboard size for a brand logo?',
        options: ['Low-res 72 PPI JPEG', 'Vector format (SVG / PDF vector)', 'Screenshot PNG'],
        correctIndex: null,
        explanation: 'Vector paths scale mathematically to any dimension without pixelation.',
      },
      {
        id: 'q-gd-2-2',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'What is the purpose of adding a 3mm bleed around a print flyer layout?',
        options: ['Preventing thin white slivers along edges after trimming', 'Adding extra text lines', 'Compressing file size'],
        correctIndex: null,
        explanation: 'Background visuals extend 3mm past the trim line to cover mechanical cutting tolerance.',
      },
      {
        id: 'q-gd-2-3',
        questionType: 'multiple_choice',
        marks: 2,
        prompt: 'What does "Three-Second Read" measure on a promotional flyer?',
        options: ['Printer warm-up time', 'How quickly a viewer grasps what is offered, who it is for, and the action to take', 'Number of decorative icons'],
        correctIndex: null,
        explanation: 'Strong hierarchy communicates the core offer and CTA within three seconds.',
      },
    ],
  });

  const challenge = {
    id: 'chal-gd-capstone',
    skillId,
    courseId,
    phaseId: 'ph-gd-8',
    title: 'Final Practical Project: Produce an Original Promotional Flyer for a Fictional Business',
    brief: 'Design an original A5 or US Letter promotional flyer for a fictional local business or event, applying your brand sheet, 60-30-10 palette, paired typography, grid alignment, and clear call-to-action.',
    instructions: 'Include a clear headline, focal visual or illustration, offer/event details (date, venue, offer, CTA), and generous margins. Export as a crisp PNG/JPG preview or print-ready PDF and explain your typography, palette, and grid decisions.',
    expectedDeliverables: [
      'Original promotional flyer file (PDF, PNG, JPG, or WebP)',
      'Design rationale detailing target audience, font pairing, 60-30-10 colour values, and grid margins',
    ],
    allowedEvidenceTypes: ['file', 'screenshot', 'project_url', 'written'],
    allowedMimeTypes: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
    maxFileSizeMb: 20,
    isRequired: true,
    submissionFormat: 'Flyer upload (PDF/PNG/JPG/WebP) or public Figma/Canva share link + written rationale',
    deliverableHint: 'Upload your promotional flyer (PDF/PNG/JPG, max 20 MB) or share a link, and explain your design choices.',
    maxScore: 25,
    passingScore: 18,
    rubric: [
      { id: 'r1', label: 'Visual Hierarchy & 3-Second Read', description: 'Unmistakable focal headline, clear offer details, and prominent CTA.', maxPoints: 7, weightPercent: 28 },
      { id: 'r2', label: 'Typography & Grid Alignment', description: 'Max 2 fonts, balanced scale contrast, clean alignment, and generous outer margins.', maxPoints: 6, weightPercent: 24 },
      { id: 'r3', label: 'Colour Contrast & Brand Fit', description: 'Cohesive 60-30-10 palette with legible >= 4.5:1 text contrast.', maxPoints: 6, weightPercent: 24 },
      { id: 'r4', label: 'Production Polish & Rationale', description: 'Clean export quality, zero clipped elements, and clear explanation of decisions.', maxPoints: 6, weightPercent: 24 },
    ],
  };

  return { course, challenge };
}

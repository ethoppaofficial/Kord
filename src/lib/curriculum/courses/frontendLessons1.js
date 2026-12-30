/**
 * Legacy curriculum seed data (test-only; not the live catalogue): frontendLessons1.js. Exports: buildFrontendPhasesPart1.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
/**
 * Frontend Development Foundations — Modules 1–4 Lesson Chapters (8 lessons)
 * Textbook-grade continuous instructional prose, worked examples, practical applications,
 * and post-submission assessment checks.
 */

/**
 * SEC-01: bundled knowledge-check answers are redacted (`correctIndex: null`);
 * real answer keys live server-side only. Widen the lesson input accepted here
 * so `LessonBlock.correctIndex` may be `null` without restoring any answers.
 * @typedef {Omit<import('../../../types/kord.d.ts').LessonBlock, 'correctIndex'> & { correctIndex?: number | null }} RedactedLessonBlock
 * @typedef {Omit<Partial<import('../../../types/kord.d.ts').Lesson>, 'blocks'> & { id: string; position: number; title: string; blocks?: RedactedLessonBlock[] }} RedactedLessonInput
 * @typedef {(lesson: RedactedLessonInput) => import('../../../types/kord.d.ts').Lesson} RedactedBuildLesson
 */

/**
 * @param {import('../../../types/kord.d.ts').CourseBuilderHelpers['buildLesson']} buildLesson
 * @param {import('../../../types/kord.d.ts').CourseBuilderHelpers['buildActivity']} buildActivity
 */
export function buildFrontendPhasesPart1(buildLesson, buildActivity) {
  // Same runtime builder, typed for the redacted (`correctIndex: null`) inputs above.
  const buildRedactedLesson = /** @type {RedactedBuildLesson} */ (/** @type {unknown} */ (buildLesson));
  return [
    {
      id: 'ph-fe-1',
      position: 1,
      title: 'Introduction to Web Development',
      summary: 'Understand how browsers, HTTP requests, HTML/CSS/JavaScript, and developer tools collaborate to render websites.',
      objectives: [
        'Explain the browser request-response cycle and Critical Rendering Path from URL to painted pixels',
        'Separate document structure (HTML), presentation (CSS), and interactive state (JavaScript) cleanly',
        'Organize relative asset directories and inspect live DOM/CSS rules using browser Developer Tools',
      ],
      difficulty: 'Beginner',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-fe-1',
          phaseId: 'ph-fe-1',
          position: 1,
          title: 'Inspect and Map a Live Webpage Architecture',
          description: 'Open any public homepage in DevTools Elements and Network tabs. Document its landmark tags, stylesheet count, and largest layout shift culprit.',
          estMinutes: 25,
          instructions: 'Inspect a site in DevTools (F12), identify <header>, <nav>, <main>, <footer>, and note 3 CSS custom properties or font rules.',
          expectedOutput: 'A brief 5-line structural breakdown saved in your activity notes.',
        }),
      ],
      lessons: [
        buildRedactedLesson({
          id: 'les-fe-1-1',
          position: 1,
          title: 'How the Web Works: Browsers, HTTP, and Rendering',
          introduction: 'Every webpage starts as plain text sent over HTTP and transformed by the browser rendering engine into pixels, layout boxes, and interactive scripts.',
          objectives: [
            'Trace an HTTPS request from DNS resolution through server response to painted screen frames',
            'Explain how the DOM, CSSOM, Render Tree, Layout, and Paint stages build a webpage',
            'Differentiate the responsibilities of HTML, CSS, and JavaScript in maintainable frontends',
            'Diagnose render-blocking bottlenecks using browser Network timing waterfalls',
          ],
          estMinutes: 30,
          blocks: [
            { type: 'heading', level: 2, text: 'From Typed URL to Server Response' },
            {
              type: 'paragraph',
              text: 'When someone enters a web address into a browser bar and presses Enter, the browser does not immediately have visual pages or buttons to display. Instead, it launches a rapid, structured conversation across the internet. First, the browser translates the human-friendly domain name into a numeric IP address through the Domain Name System (DNS), checking local caches, operating system caches, and recursive resolvers until it locates the server hosting the site. Next, over HTTPS, the client and server perform a TCP and TLS handshake to establish an encrypted channel that prevents eavesdropping or tampering in transit.',
            },
            {
              type: 'paragraph',
              text: 'Once the secure connection opens, the browser sends an HTTP GET request asking for the document at the requested path, typically returning `index.html`. That initial response arrives as a stream of plain UTF-8 text bytes alongside HTTP status codes (`200 OK`, `301` redirect, or `404 Not Found`) and caching headers (`Cache-Control`). Because the browser starts parsing HTML bytes as soon as the first packets arrive rather than waiting for every image on the page, fast initial server responses and lean HTML directly accelerate how quickly visitors see real content.',
            },
            { type: 'heading', level: 2, text: 'The Critical Rendering Path Inside the Browser' },
            {
              type: 'paragraph',
              text: 'Receiving HTML text is only half the journey; turning markup into visible, responsive geometry requires the browser’s Critical Rendering Path. As the HTML parser reads opening and closing tags from top to bottom, it constructs the Document Object Model (DOM)—an in-memory tree of parent, child, and sibling nodes representing headings, paragraphs, links, and containers. Whenever the parser encounters a stylesheet link (`<link rel="stylesheet" href="...">`), it fetches that CSS file and parses declarations into a parallel CSS Object Model (CSSOM) tree storing resolved cascade and inheritance rules.',
            },
            {
              type: 'paragraph',
              text: 'CSS is considered render-blocking by default because rendering unstyled HTML before styles arrive produces jarring layout flashes. Once both trees are ready, the engine combines visible DOM nodes with matching CSSOM rules to build the Render Tree, intentionally omitting hidden elements like `display: none` or `<head>` metadata. Next comes Layout (also called Reflow), where the engine calculates exact widths, heights, line wraps, and coordinates relative to the device viewport. Finally, Paint fills text, borders, shadows, and backgrounds onto layers composited smoothly onto the GPU screen.',
            },
            {
              type: 'table',
              title: 'The Three Core Frontend Layers',
              headers: ['Layer', 'Primary Responsibility', 'Engineering Standard', 'Typical Anti-Pattern'],
              rows: [
                ['HTML', 'Semantic meaning, document outline, and accessible roles', 'Pick elements by meaning (`<nav>`, `<article>`, `<button>`), never by default font size', 'Using nested `<div>` elements for interactive buttons or headings'],
                ['CSS', 'Typography, color contrast, spacing tokens, and responsive grids', 'Decouple design from markup with classes and `:root` custom properties', 'Sprinkling inline `style="..."` or `!important` overrides across HTML'],
                ['JavaScript', 'Dynamic state, filtering, validation, and asynchronous network updates', 'Enhance valid semantic markup progressively and sanitize rendered text', 'Building core links out of `onclick` strings that break without JS'],
              ],
            },
            { type: 'heading', level: 2, text: 'Why Separation of Concerns Keeps Projects Healthy' },
            {
              type: 'paragraph',
              text: 'Keeping structural meaning in HTML, visual design in CSS, and interactive behavior in JavaScript is not an academic preference—it protects real users and teammates. Screen readers navigate a page primarily through HTML landmarks and heading hierarchy, meaning visually styled bold `<div>` text fails assistive navigation completely. Meanwhile, keeping colors, radii, and layout tracks inside modular CSS means redesigning a brand palette touches one token file rather than hunting through forty HTML templates.',
            },
            {
              type: 'paragraph',
              text: 'JavaScript sits on top of that resilient foundation. Remember that standard `<script>` tags without `defer` pause HTML parsing while the browser downloads and executes JavaScript, delaying first paint on slower mobile connections. Placing `<script defer src="..."></script>` in the document head downloads scripts in parallel without blocking HTML parsing and runs them safely once the DOM tree is complete.',
            },
            { type: 'heading', level: 2, text: 'Common Beginner Mistakes & How to Avoid Them' },
            {
              type: 'paragraph',
              text: 'Beginners frequently trip over three predictable rendering pitfalls. First is piling unoptimized scripts at the top of `<head>` without `defer`, freezing blank white screens on cellular connections. Second is overloading pages with huge uncompressed hero images lacking explicit `width` and `height` attributes, causing Layout shifts that make buttons jump right as visitors tap them. Third is mixing inline presentation styling inside HTML markup, making responsive mobile adjustments painful later. Testing your Network tab throttled to "Fast 3G" early reveals these issues long before launch.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Trace a Real Site’s Rendering Waterfall',
              instructions: 'Open any public news or documentation homepage in browser Developer Tools and switch to the Network panel with "Disable cache" checked. Reload the page once, filter by Doc and CSS, and inspect the first HTML document response alongside the first two stylesheets.\n\nWrite a concise diagnostic memo noting: (1) total time until DOMContentLoaded versus Load, (2) which assets blocked initial paint, and (3) three semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`) found in the Elements tree.',
              expectedOutcome: 'Your breakdown cleanly identifies the HTML request sequence, explains whether CSS or render-blocking JS delayed paint, and maps the page’s structural HTML landmarks vs. visual CSS classes.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which two internal trees does the browser combine before computing element positions on screen?',
              options: ['DNS Tree and File Tree', 'DOM and CSSOM', 'JSON Tree and Event Loop'],
              correctIndex: null,
              explanation: 'The browser merges parsed HTML structure (DOM) and parsed stylesheet rules (CSSOM) into the Render Tree before running Layout and Paint.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why is CSS treated as render-blocking during the Critical Rendering Path?',
              options: ['Browsers cannot download HTML and CSS concurrently', 'Rendering raw unstyled DOM before CSSOM arrives would flash broken geometry and require costly re-layout', 'JavaScript syntax forbids async stylesheets'],
              correctIndex: null,
              explanation: 'Waiting for CSSOM ensures the Render Tree paints accurate fonts, contrast, and layout geometry on first presentation.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What does adding the `defer` attribute to a `<script>` tag in `<head>` accomplish?',
              options: ['Executes the script synchronously before any HTML parses', 'Downloads the script in parallel without blocking HTML parsing and runs it once the DOM is built', 'Skips script execution on desktop viewports'],
              correctIndex: null,
              explanation: '`defer` avoids render-blocking pauses while guaranteeing DOM elements are parsed before script execution begins.',
            },
          ],
          summary: 'Understanding HTTP delivery and the Critical Rendering Path explains why clean HTML, lean CSS, and deferred scripts deliver fast, accessible experiences.',
          takeaways: [
            'Browsers build the DOM and CSSOM in parallel, then merge them into the Render Tree for Layout and Paint',
            'Keep structure in semantic HTML, visual styling in CSS, and dynamic behavior in deferred JavaScript',
            'Explicit image dimensions and lean CSS minimize layout shifts and speed up first visual paint',
          ],
          furtherReading: [
            { title: 'MDN: How the Web Works', url: 'https://developer.mozilla.org/en-US/docs/Learn/Getting_started_with_the_web/How_the_Web_works' },
            { title: 'web.dev: Critical Rendering Path', url: 'https://web.dev/articles/critical-rendering-path' },
          ],
          completionCriteria: 'Read the rendering cycle guide, complete the DevTools waterfall exercise, and answer all 3 assessment questions.',
        }),
        buildRedactedLesson({
          id: 'les-fe-1-2',
          position: 2,
          title: 'Project Folder Hygiene & Browser DevTools',
          introduction: 'Consistent project organization and daily DevTools inspection save hours of guesswork when diagnosing broken relative paths, specificity conflicts, or mobile overflow.',
          objectives: [
            'Organize clean lowercase asset folders using portable relative URLs across pages',
            'Trace winning CSS rules and Box Model dimensions in the DevTools Elements and Computed panels',
            'Diagnose runtime JavaScript errors and broken 404 assets via Console and Network tabs',
            'Verify mobile layout behavior safely across 375px and tablet breakpoints using Device Mode',
          ],
          estMinutes: 28,
          blocks: [
            { type: 'heading', level: 2, text: 'Why File Naming and Relative Paths Matter' },
            {
              type: 'paragraph',
              text: 'Many baffling beginner bugs have nothing to do with syntax—they happen because a site works on a local laptop (`C:\\Users\\Alex\\Site\\Images\\Hero Photo.png`) and immediately collapses once uploaded to a Linux web server. Windows and macOS filesystems default to case-insensitive lookups, whereas almost every production web server is strictly case-sensitive: linking `hero.png` when the file is named `Hero.png` triggers an instant `404 Not Found` error online. Spaces inside filenames similarly encode awkwardly as `%20`, inviting typos across stylesheets.',
            },
            {
              type: 'paragraph',
              text: 'Adopting strict lowercase kebab-case naming (`hero-banner.webp`, `service-card.css`, `inquiry-form.js`) eliminates platform surprises completely. Equally critical is choosing relative paths (`./styles/main.css` or `../images/logo.svg` from nested pages) rather than root-absolute paths (`/styles/main.css`) unless you control the root domain. If you deploy a portfolio under `https://username.github.io/bakery-site/`, a root-absolute `/styles/main.css` looks at `https://username.github.io/styles/main.css` and misses your project folder entirely.',
            },
            {
              type: 'code',
              title: 'Recommended Starter Directory Tree',
              language: 'text',
              code: 'harbour-bakery/\n├── index.html\n├── menu.html\n├── contact.html\n├── styles/\n│   ├── tokens.css\n│   └── main.css\n├── scripts/\n│   └── app.js\n└── images/\n    ├── sourdough-hero.webp\n    └── bakery-logo.svg',
            },
            { type: 'heading', level: 2, text: 'Using Browser Developer Tools Like an Engineer' },
            {
              type: 'paragraph',
              text: 'Guessing blindly inside a code editor—changing padding from `16px` to `24px`, saving, refreshing, and wondering why nothing moved—wastes immense time. Browser Developer Tools (opened with `F12` or `Cmd+Opt+I` / `Ctrl+Shift+I`) let you inspect the live parsed DOM, experiment with styles in real time, and see the exact arithmetic behind every pixel on screen.',
            },
            {
              type: 'paragraph',
              text: 'When a CSS rule refuses to apply, inspect the target node in the **Elements** panel and check two views side by side: **Styles** and **Computed**. The Styles pane shows rules sorted from highest specificity down, crossing out overridden declarations with strikethrough lines and revealing typos with a subtle warning icon. The **Computed** tab answers the final truth: it displays the exact resolved font size, color hex, margin, border, and padding actually painted, with an interactive Box Model diagram showing whether an element is overflowing its parent.',
            },
            {
              type: 'steps',
              title: 'Daily 4-Step DevTools Debugging Routine',
              items: [
                'Right-click the misbehaving button or card and select Inspect to highlight its live DOM node and inspect ancestor containers.',
                'Open the Console tab first: any red SyntaxError, TypeError, or missing 404 asset path explains broken behavior immediately.',
                'Switch to Computed styles to confirm which rule won specificity and whether `box-sizing`, `flex`, or `width` caused unexpected wrapping.',
                'Toggle Device Toolbar (`Ctrl/Cmd + Shift + M`) and drag viewport width down to 360px–375px to catch horizontal overflow early.',
              ],
            },
            { type: 'heading', level: 2, text: 'Avoiding Common Workspace Pitfalls' },
            {
              type: 'paragraph',
              text: 'One common error occurs when developers edit CSS directly inside DevTools, love the result, refresh the browser tab, and watch every temporary tweak vanish. Remember that DevTools inspects and modifies an ephemeral in-memory copy unless mapped to a workspace—always copy verified adjustments straight back into your `.css` file and re-verify after reload. Similarly, never ignore warnings in the Console about mixed content (`http://` assets inside an `https://` page) or missing `favicon.ico` and font files; a clean site keeps zero avoidable console errors.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Audit Folder Paths & Live Computed Styles',
              instructions: 'Create a minimal local starter folder with `index.html`, `styles/main.css`, and `scripts/app.js` using lowercase kebab-case filenames and clean relative paths (`./styles/main.css`). Open `index.html` in your browser, launch DevTools, inspect the primary heading in the Computed tab, and temporarily test a typography adjustment before saving the clean rule back into `main.css`.\n\nDocument what happened in the Network panel if you intentionally misspell a stylesheet path (`./styles/missing.css`), then restore the working path.',
              expectedOutcome: 'You verify zero 404 console errors on the healthy build, observe the exact status 404 diagnostic when testing a broken path, and accurately read computed Box Model dimensions.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why can a filename like `Hero Banner.PNG` work locally on Windows/macOS yet fail after deployment to Linux static hosting?',
              options: ['Linux servers block PNG files over 100 KB', 'Production Linux web servers are strictly case-sensitive and treat spaces awkwardly', 'Relative paths never work with PNG images'],
              correctIndex: null,
              explanation: 'Case-sensitive Linux servers reject mismatched capitalization (e.g., `hero.png` vs `Hero.png`), so lowercase hyphenated names prevent broken production links.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which DevTools view shows the final winning values for font-size, margin, padding, and width after all CSS overrides resolve?',
              options: ['Application storage', 'The Computed tab alongside the Box Model diagram', 'Performance memory heap'],
              correctIndex: null,
              explanation: 'Computed displays the final resolved property values and links directly to the overriding CSS rule.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What risk arises from editing CSS inside DevTools Elements without copying changes back to your source stylesheet?',
              options: ['Changes immediately overwrite the remote server', 'All in-browser tweaks disappear the moment the page reloads', 'DevTools disables JavaScript event listeners'],
              correctIndex: null,
              explanation: 'DevTools edits live in ephemeral browser memory; verified fixes must be saved back into source CSS files.',
            },
          ],
          summary: 'Lowercase kebab-case file structures, portable relative paths, and methodical DevTools inspection prevent hours of avoidable layout and path bugs.',
          takeaways: [
            'Use strictly lowercase hyphenated filenames and relative paths (`./styles/main.css`)',
            'Inspect Console and Network tabs first whenever styles or scripts appear missing',
            'Use DevTools Computed and Device Mode (375px) to verify real styling and mobile fit',
          ],
          furtherReading: [
            { title: 'Chrome DevTools Overview', url: 'https://developer.chrome.com/docs/devtools/overview' },
          ],
          completionCriteria: 'Organize a clean relative directory tree, verify DevTools Computed & Network diagnostics, and pass all 3 questions.',
        }),
      ],
    },
    {
      id: 'ph-fe-2',
      position: 2,
      title: 'HTML Fundamentals',
      summary: 'Author semantic, accessible HTML5 documents with proper headings, landmarks, links, tables, and media attributes.',
      objectives: [
        'Structure full pages with semantic landmarks (<header>, <nav>, <main>, <section>, <article>, <footer>)',
        'Maintain sequential heading outlines (<h1> to <h3>) for assistive navigation and SEO clarity',
        'Write descriptive alt text, accessible tables, and clear non-generic hyperlink labels',
      ],
      difficulty: 'Beginner',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-fe-2',
          phaseId: 'ph-fe-2',
          position: 1,
          title: 'Write a Semantic 3-Section Business Homepage Skeleton',
          description: 'Draft pure HTML5 (no CSS yet) for a local service business with <header>, <nav>, hero <section>, services <article> cards, and <footer>.',
          estMinutes: 30,
          instructions: 'Verify there is exactly one <h1>, no skipped heading levels, and meaningful alt text on every <img>.',
          expectedOutput: 'Valid semantic HTML document outline verified without skipped heading levels.',
        }),
      ],
      lessons: [
        buildRedactedLesson({
          id: 'les-fe-2-1',
          position: 1,
          title: 'Document Anatomy, Landmarks, and Semantic Tags',
          introduction: 'Screen readers and search engines rely on HTML landmarks and heading hierarchy—not visual font sizes—to understand and navigate every webpage.',
          objectives: [
            'Identify essential `<head>` metadata including charset, viewport, and descriptive document title',
            'Structure pages with `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, and `<footer>` landmarks',
            'Enforce a strict sequential heading outline starting from a single `<h1>`',
            'Choose native `<button>` vs `<a>` accurately for interactive controls vs page navigation',
          ],
          estMinutes: 30,
          blocks: [
            { type: 'heading', level: 2, text: 'The Anatomy of a Complete HTML5 Document' },
            {
              type: 'paragraph',
              text: 'Every standards-compliant HTML page opens with `<!DOCTYPE html>` so browsers run in Standards Mode rather than legacy Quirks Mode box calculations. Inside `<html lang="en">`, the `lang` attribute tells screen readers which pronunciation dictionary to load and helps translation tools detect source language reliably. Inside `<head>`, `<meta charset="UTF-8" />` guarantees symbols like currency signs and accented characters render without corruption, while `<meta name="viewport" content="width=device-width, initial-scale=1.0" />` instructs mobile browsers not to shrink the layout down to a tiny zoomed-out desktop canvas.',
            },
            {
              type: 'paragraph',
              text: 'Choosing an accurate `<title>` inside `<head>` matters equally for accessibility and search visibility: screen readers announce the page title first upon tab switch, and search engines display it as the primary result link. Writing specific titles such as `Services & Pricing — Harbour Bakery` rather than generic `Home` makes multi-tab navigation effortless.',
            },
            { type: 'heading', level: 2, text: 'Why Semantic Landmarks Beat Div Soup' },
            {
              type: 'paragraph',
              text: 'Replacing generic `<div class="top">` or `<div class="content">` wrappers with HTML5 semantic landmarks creates a programmatic map of your page. Assistive technology users routinely press a shortcut key to pull up a rotor list of landmarks—jumping straight past repeating navigation bars into `<main>`, inspecting primary `<nav aria-label="Primary">` links, or checking contact details inside `<footer>`. An `<article>` represents self-contained syndicated content (like a blog post or service summary card), whereas `<section>` groups thematically related blocks inside a view, ideally tied to a heading via `aria-labelledby`.',
            },
            {
              type: 'code',
              title: 'Accessible Semantic Page Skeleton',
              language: 'html',
              code: '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>Harbour Bakery — Fresh Sourdough Daily</title>\n</head>\n<body>\n  <header>\n    <nav aria-label="Primary">\n      <a href="./index.html">Harbour Bakery</a>\n      <a href="#menu">Menu</a>\n      <a href="#contact">Contact</a>\n    </nav>\n  </header>\n  <main>\n    <section aria-labelledby="hero-title">\n      <h1 id="hero-title">Stone-Milled Bread Baked Every Morning</h1>\n      <p>Slow-fermented loaves crafted daily in small batches.</p>\n    </section>\n    <section aria-labelledby="menu-title">\n      <h2 id="menu-title">Daily Menu Highlights</h2>\n      <article>\n        <h3>Country Rye Loaf</h3>\n        <p>48-hour cold ferment with toasted caraway and crisp crust.</p>\n      </article>\n    </section>\n  </main>\n  <footer>\n    <p>&copy; 2026 Harbour Bakery</p>\n  </footer>\n</body>\n</html>',
            },
            { type: 'heading', level: 2, text: 'Heading Order and Interactive Control Semantics' },
            {
              type: 'paragraph',
              text: 'Treat headings (`<h1>` through `<h6>`) strictly as a hierarchical outline—never as font-size shortcuts. Every page should open with one primary `<h1>` matching the main subject, divide major bands with `<h2>`, and nest subtopics cleanly under `<h3>`. Jumping straight from `<h1>` to `<h4>` because `<h4>` happened to look smaller breaks screen-reader mental models; whenever you want smaller visual type on an `<h2>`, adjust CSS `font-size` instead of corrupting the HTML outline.',
            },
            {
              type: 'paragraph',
              text: 'The same precision applies to `<a href="...">` versus `<button type="button">`. Use `<a>` with a valid destination `href` strictly for navigating to another page, file, or anchor section. Use `<button>` for in-page actions such as opening a drawer, submitting a form, or toggling a filter. Native `<button>` elements automatically participate in Tab focus order, respond to both `Enter` and `Space`, and communicate button semantics to assistive tools—whereas a clickable `<div class="btn">` fails keyboard users completely unless manually patched with tabindex, role, and keydown listeners.',
            },
            { type: 'heading', level: 2, text: 'Common Mistakes & Verification Habits' },
            {
              type: 'paragraph',
              text: 'Avoid nesting multiple `<main>` elements visible at once, wrapping entire navigation menus inside `<div>` without `<nav>`, or forgetting `type="button"` on non-submit buttons inside a `<form>` (an untyped `<button>` inside a form defaults to `type="submit"` and triggers unintended reloads). Before styling any page, view it in unstyled browser default CSS: if the outline reads clearly from top to bottom with clear section headings and working Tab focus, your HTML backbone is solid.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Author & Validate a Zero-CSS Semantic Skeleton',
              instructions: 'Draft a standalone HTML5 page (`practice-skeleton.html`) for a fictional local studio or cafe with zero CSS attached. Include `<header>`, `<nav aria-label="Primary">`, `<main>` containing three distinct `<section>` bands (`Hero`, `Services` with two `<article>` items, and `About`), plus `<footer>`.\n\nEnsure there is exactly one `<h1>`, zero skipped heading levels, and at least one properly typed `<button type="button">` versus navigation `<a>` links.',
              expectedOutcome: 'Opening the file unstyled displays a clear hierarchical outline; tabbing with keyboard navigates cleanly across links and buttons with zero skipped heading ranks.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which element should you use for an interactive action that opens a mobile menu without navigating to a URL?',
              options: ['`<div class="btn">`', '`<a href="#">`', '`<button type="button">`'],
              correctIndex: null,
              explanation: '`<button type="button">` natively supports keyboard focus, Enter/Space activation, and assistive screen-reader button announcements without altering the URL hash.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why should you avoid jumping directly from `<h1>` to `<h4>` simply because `<h4>` looks visually smaller?',
              options: ['Browsers refuse to render `<h4>` after `<h1>`', 'Screen readers and search engines rely on sequential `<h1>`–`<h3>` nesting as an outline; visual size belongs in CSS', 'CSS classes cannot style `<h2>` elements'],
              correctIndex: null,
              explanation: 'Headings define document structure; always pick heading rank by outline level and control visual font size via CSS.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What happens on mobile screens if you omit `<meta name="viewport" content="width=device-width, initial-scale=1.0">`?',
              options: ['Mobile browsers zoom out to a simulated ~980px desktop width, making text tiny and media queries misfire', 'HTML5 landmarks stop parsing', 'Images fail to decode'],
              correctIndex: null,
              explanation: 'Without the viewport meta tag, phones simulate a wide virtual desktop canvas and ignore mobile breakpoints.',
            },
          ],
          summary: 'Semantic landmarks, sequential heading levels, and native interactive elements create an accessible document backbone before a single line of CSS is written.',
          takeaways: [
            'Include `lang="en"`, UTF-8 charset, and viewport meta on every page',
            'Keep heading hierarchy sequential (`h1` -> `h2` -> `h3`) without skipping levels for visual size',
            'Use `<a href>` for navigation and native `<button>` for in-page actions',
          ],
          furtherReading: [
            { title: 'MDN: HTML Elements Reference', url: 'https://developer.mozilla.org/en-US/docs/Web/HTML/Element' },
          ],
          completionCriteria: 'Build and tab-test a semantic HTML5 skeleton and pass all 3 assessment questions.',
        }),
        buildRedactedLesson({
          id: 'les-fe-2-2',
          position: 2,
          title: 'Links, Images, Lists, and Accessible Tables',
          introduction: 'Media, hyperlinks, and structured data need disciplined HTML attributes so pages load without jarring layout jumps and remain clear across screen readers.',
          objectives: [
            'Write informative versus decorative `alt` attributes for images accurately',
            'Prevent Cumulative Layout Shift (CLS) using explicit media dimensions and modern formats',
            'Write descriptive hyperlink text and accessible external link attributes',
            'Construct structured data tables using `<caption>`, `<thead>`, `<tbody>`, and `scope`',
          ],
          estMinutes: 28,
          blocks: [
            { type: 'heading', level: 2, text: 'Purposeful Link Text and Safe External Navigation' },
            {
              type: 'paragraph',
              text: 'Hyperlinks connect the entire web, yet poorly written link labels sabotage usability. Screen reader users frequently pull up a dedicated "Links List" to scan all links on a page out of surrounding paragraph context. When an interface repeats "Click here", "Read more", or "Learn more" five times down a services section, someone listening to the link list hears five identical meaningless destinations.',
            },
            {
              type: 'paragraph',
              text: 'Writing self-explanatory link labels—such as "Read the wholesale sourdough pricing guide" or "Download 2026 safety inspection checklist (PDF, 1.2 MB)"—benefits everyone scanning visually or audibly. When linking outward to third-party sites in a new tab (`target="_blank"`), always include `rel="noopener noreferrer"` so the external page cannot access `window.opener` and manipulate your originating tab.',
            },
            { type: 'heading', level: 2, text: 'Informative vs. Decorative Image Accessibility & Stability' },
            {
              type: 'paragraph',
              text: 'Every `<img>` tag requires an `alt` attribute, though what belongs inside `alt` depends strictly on context. **Informative images** carry essential meaning not stated elsewhere—for instance, `alt="Three seeded rye loaves cooling on a wire bakery rack"`—describing concise visual facts without beginning with redundant phrases like "Image of" or "Photo showing". By contrast, **purely decorative icons or dividers** sitting next to already-descriptive labels ("Download Menu" beside a small paperclip icon) should carry an explicit empty attribute `alt=""`. Leaving `alt` off altogether forces screen readers to read ugly raw filenames like `icon-24px-v2.svg` aloud.',
            },
            {
              type: 'paragraph',
              text: 'Just as important as text accessibility is visual layout stability. When browsers encounter an `<img>` without intrinsic `width` and `height` attributes, they initially reserve zero vertical space, paint the text below, and suddenly shove paragraphs downward once image headers decode—causing frustrating Cumulative Layout Shift (CLS). Always declare proportional `width` and `height` attributes on `<img>` elements (letting CSS `max-width: 100%; height: auto;` scale them smoothly), add `loading="lazy"` to below-the-fold photos, and prefer modern WebP/AVIF formats where supported.',
            },
            { type: 'heading', level: 2, text: 'Ordered Lists vs. Accessible Data Tables' },
            {
              type: 'paragraph',
              text: 'Use `<ul>` for unordered sets where item sequence does not change meaning (ingredients, feature highlights), and `<ol>` strictly when step order matters (recipe directions, installation checklists). Reserve `<table>` exclusively for genuine tabular row-and-column data—never for two-column page layouts, which belong in CSS Grid or Flexbox. Inside a data table, include `<caption>` summarizing the dataset, separate header and body rows using `<thead>` and `<tbody>`, and use `<th scope="col">` or `<th scope="row">` so screen readers announce the column header alongside each cell value automatically.',
            },
            {
              type: 'code',
              title: 'Accessible Pricing Table Markup',
              language: 'html',
              code: '<table>\n  <caption>Weekly Wholesale Loaf Tiers</caption>\n  <thead>\n    <tr>\n      <th scope="col">Package</th>\n      <th scope="col">Loaves / Week</th>\n      <th scope="col">Unit Price</th>\n    </tr>\n  </thead>\n  <tbody>\n    <tr>\n      <th scope="row">Cafe Starter</th>\n      <td>20</td>\n      <td>$4.80</td>\n    </tr>\n    <tr>\n      <th scope="row">Bistro Daily</th>\n      <td>60</td>\n      <td>$4.20</td>\n    </tr>\n  </tbody>\n</table>',
            },
            { type: 'heading', level: 2, text: 'Common Mistakes to Catch Before Publishing' },
            {
              type: 'paragraph',
              text: 'Watch out for stuffing keywords into `alt` tags (which annoys assistive users and hurts search quality), omitting `scope` attributes on multi-column tables, or leaving broken empty `<a href="#">` placeholders in production menus. Running an HTML validator plus inspecting image dimensions ensures every visual and structural element behaves reliably even on throttled mobile networks.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Upgrade Media, Links, and a Pricing Table',
              instructions: 'Add a Products & Hours section to your HTML skeleton containing: (1) one informative hero/product `<img>` with accurate `alt`, explicit `width`/`height`, and `loading="lazy"` note if below the fold, (2) one decorative icon `<img>` with `alt=""`, (3) two descriptive anchor links (no "Click here" phrasing), and (4) a 3-column hours or pricing `<table>` using `<caption>`, `<thead>`, `<tbody>`, and `<th scope="col">`.',
              expectedOutcome: 'Every image carries purposeful `alt` or `alt=""` with aspect dimensions, links read clearly out of context, and the table programmatically associates headers to every data cell.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What is the proper `alt` attribute for a decorative star icon sitting directly beside the visible text "4.9 Customer Rating"?',
              options: ['Omit the alt attribute completely', 'Set `alt=""` so screen readers skip redundant decoration', 'Write `alt="star icon graphic png"`'],
              correctIndex: null,
              explanation: 'Empty `alt=""` signals assistive tools to bypass decorative icons cleanly; omitting `alt` altogether triggers raw filename announcements.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why should `<img>` tags include explicit HTML `width` and `height` attributes even when CSS sets `width: 100%; height: auto;`?',
              options: ['Browsers compute the aspect ratio upfront and reserve space before pixels download, preventing layout jump (CLS)', 'CSS Grid ignores images without pixel widths', 'It converts JPEG files to WebP automatically'],
              correctIndex: null,
              explanation: 'Providing intrinsic dimensions allows browsers to calculate exact vertical space before image bytes finish downloading.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which attributes belong on `<th>` headers inside a structured comparison table?',
              options: ['`tabindex="-1"`', '`scope="col"` or `scope="row"` alongside `<thead>` and `<tbody>`', '`placeholder="header"`'],
              correctIndex: null,
              explanation: '`scope="col"` and `scope="row"` explicitly map header labels to corresponding data cells for screen-reader navigation.',
            },
          ],
          summary: 'Descriptive link labels, contextual `alt` attributes, aspect dimensions, and explicit table scopes make web content accessible and visually stable.',
          takeaways: [
            'Write link labels that make complete sense when read out of surrounding sentence context',
            'Use descriptive `alt` for informative photos and explicit `alt=""` for purely decorative icons',
            'Set `width` and `height` attributes on images to prevent jarring Cumulative Layout Shift',
          ],
          furtherReading: [
            { title: 'W3C WAI: Images Tutorial', url: 'https://www.w3.org/WAI/tutorials/images/' },
          ],
          completionCriteria: 'Complete the media and table exercise and answer all 3 assessment questions.',
        }),
      ],
    },
    {
      id: 'ph-fe-3',
      position: 3,
      title: 'CSS Fundamentals',
      summary: 'Control selectors, specificity, cascade order, typography, CSS custom properties, and the CSS Box Model accurately.',
      objectives: [
        'Predict CSS cascade and specificity resolution cleanly without resorting to `!important`',
        'Centralize brand colors, typography, and spacing scales using `:root` CSS custom properties',
        'Apply `box-sizing: border-box` and distinct margin vs. padding spacing discipline',
        'Design legible typographic hierarchies satisfying WCAG AA color contrast ratios',
      ],
      difficulty: 'Beginner',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-fe-3',
          phaseId: 'ph-fe-3',
          position: 1,
          title: 'Build a Reusable Tokenised Stylesheet',
          description: 'Define :root variables for background, surface, primary text, accent colour, and spacing scale, then style a 2-card section using clean class selectors.',
          estMinutes: 30,
          instructions: 'Verify WCAG AA contrast (>= 4.5:1) on body text and buttons.',
          expectedOutput: 'CSS file using :root tokens and border-box sizing with zero !important overrides.',
        }),
      ],
      lessons: [
        buildRedactedLesson({
          id: 'les-fe-3-1',
          position: 1,
          title: 'Cascade, Specificity, and CSS Custom Properties',
          introduction: 'CSS bugs rarely appear at random—they happen when specificity conflicts or scattered hardcoded values fight one another across stylesheets.',
          objectives: [
            'Explain how Origin, Specificity weight, and Source Order resolve competing CSS rules',
            'Compare element, class/attribute, and ID selector weights accurately',
            'Architect flat, single-class selectors to keep overrides predictable',
            'Centralize colors, spacing, and radii inside `:root` CSS custom properties',
          ],
          estMinutes: 30,
          blocks: [
            { type: 'heading', level: 2, text: 'How the CSS Cascade Decides Winners' },
            {
              type: 'paragraph',
              text: 'Every CSS declaration applied to an element runs through a deterministic tie-breaking algorithm called the **Cascade**. First, the browser compares **Origin and Importance** (browser user-agent defaults vs. author stylesheets vs. `!important` flags). Second, for rules of equal origin, it calculates **Specificity**: a three-part score `(IDs, Classes/Pseudo-classes/Attributes, Elements/Pseudo-elements)`. Third, if two selectors tie completely in specificity, **Source Order** breaks the tie—meaning whichever rule appears later in the CSS file wins.',
            },
            {
              type: 'paragraph',
              text: 'Think of specificity like a three-column scoreboard `(A, B, C)` where no number ever "carries over" to the next column. An ID selector (`#hero-cta`) scores `(1, 0, 0)`, which defeats even eleven stacked classes `(0, 11, 0)`. Meanwhile, `.nav .nav-link` scores `(0, 2, 0)`—stronger than a bare class `.btn` `(0, 1, 0)` or element chain `header nav a` `(0, 0, 3)`. When developers reach for `#sidebar ul li a.active` out of habit, trying to adjust one link color later with `.btn-muted` fails silently because `(0, 1, 0)` loses to `(1, 1, 3)`.',
            },
            {
              type: 'table',
              title: 'Selector Specificity Comparison',
              headers: ['Selector', 'Specificity (ID, Class, Element)', 'Maintainability Verdict'],
              rows: [
                ['`a`', '(0, 0, 1)', 'Good for clean base element defaults'],
                ['`.card-title`', '(0, 1, 0)', 'Ideal: flat, predictable, easily overridden by modifier classes'],
                ['`.card-header .card-title:hover`', '(0, 3, 0)', 'Moderate: acceptable for intentional state coupling'],
                ['`#main ul li a`', '(1, 0, 3)', 'Fragile: ID locks styling tightly to DOM structure'],
              ],
            },
            { type: 'heading', level: 2, text: 'Flat Architecture and `:root` Design Tokens' },
            {
              type: 'paragraph',
              text: 'Keeping selectors flat—usually one descriptive class like `.service-card` or `.btn-primary`—eliminates specificity arms races. Instead of reaching for `!important` (which breaks natural cascade order and forces future overrides to stack even more `!important` flags), keep base rules low-specificity and place variant modifiers cleanly below base rules.',
            },
            {
              type: 'paragraph',
              text: 'Pairing flat classes with **CSS Custom Properties** (`--token-name`) turns scattered hex codes into a clean single source of truth. Defining tokens inside `:root` makes them inherit across the whole document so changing `--brand-primary` updates every button, focus ring, and link highlight simultaneously without search-and-replace errors.',
            },
            {
              type: 'code',
              title: 'Clean :root Design Tokens & Flat Button Classes',
              language: 'css',
              code: ':root {\n  --bg-page: #f8fafc;\n  --bg-surface: #ffffff;\n  --text-main: #0f172a;\n  --text-muted: #475569;\n  --brand-primary: #1d4ed8;\n  --brand-hover: #1e40af;\n  --radius-card: 12px;\n}\n\n.btn {\n  display: inline-flex;\n  align-items: center;\n  padding: 10px 18px;\n  border-radius: 8px;\n  font-weight: 600;\n  text-decoration: none;\n}\n\n.btn-primary {\n  background: var(--brand-primary);\n  color: #ffffff;\n}\n\n.btn-primary:hover {\n  background: var(--brand-hover);\n}',
            },
            { type: 'heading', level: 2, text: 'Common Mistakes & Refactoring Habits' },
            {
              type: 'paragraph',
              text: 'Watch out for styling via IDs (`#header-btn`), duplicating hex colors directly inside twenty rules, or sprinkling `!important` whenever a style fails to apply. Whenever a declaration is ignored, open DevTools Styles to see which higher-specificity rule won—then simplify the winning selector rather than escalating specificity further.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Refactor High-Specificity Rules into Tokenised Flat Classes',
              instructions: 'Create a stylesheet defining `:root` tokens for page background, surface, primary ink, muted ink, and primary accent. Write base `.card` and `.btn` classes paired with a `.card-featured` modifier (`border-color: var(--brand-primary)`) using zero ID selectors and zero `!important` overrides.\n\nTest placing `.card` before `.card-featured` and inspect in DevTools Styles that modifier rules resolve cleanly via source order.',
              expectedOutcome: 'All components share consistent `:root` variables, every selector carries <= `(0, 2, 0)` weight, and modifying one root color token updates the entire preview cleanly.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which selector has the highest specificity weight?',
              options: ['`.nav .nav-link`', '`#header-cta`', '`header nav ul li a`'],
              correctIndex: null,
              explanation: 'An ID selector (`#header-cta` = 1,0,0) outweighs any combination of class (`0,2,0`) or element (`0,0,4`) selectors.',
            },
            {
              type: 'knowledge_check',
              prompt: 'When two CSS rules share identical specificity `(0, 1, 0)` on the same property, how does the browser choose which wins?',
              options: ['Alphabetical property order', 'Whichever rule appears later in source order', 'Shorter class name wins'],
              correctIndex: null,
              explanation: 'After Origin and Specificity tie, CSS applies the declaration appearing later in stylesheet source order.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What is the primary architectural benefit of storing palette colors in `:root` CSS custom properties?',
              options: ['Variables compress image sizes', 'Centralizes theme colors in one location so brand updates propagate without manual hunt-and-replace edits', 'Custom properties override `!important` automatically'],
              correctIndex: null,
              explanation: 'Centralized `:root` tokens create a single source of truth across components and hover/focus states.',
            },
          ],
          summary: 'Flat single-class architecture paired with `:root` custom properties makes styling predictable, modular, and effortless to evolve.',
          takeaways: [
            'Reserve IDs for anchors and JavaScript hooks—never CSS styling',
            'Keep selectors flat (`0,1,0` or `0,2,0`) so modifiers override via clean source order',
            'Store shared colors, spacing, and radii inside `:root` custom properties',
          ],
          furtherReading: [
            { title: 'MDN: Specificity', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/Specificity' },
          ],
          completionCriteria: 'Build a tokenised class-based stylesheet and answer all 3 assessment questions.',
        }),
        buildRedactedLesson({
          id: 'les-fe-3-2',
          position: 2,
          title: 'The CSS Box Model, Typography, and Colour Contrast',
          introduction: 'Every visible HTML node renders as a rectangular box composed of content, padding, border, and margin—and mastering box geometry alongside typographic rhythm transforms rough layouts into calm interfaces.',
          objectives: [
            'Explain the difference between `content-box` and `border-box` sizing behavior',
            'Use padding for internal breathing room and margin for external sibling spacing consistently',
            'Set comfortable body typography (`font-size`, `line-height`, and `max-width: 65ch`)',
            'Verify WCAG AA color contrast (`>= 4.5:1`) on body text and interactive controls',
          ],
          estMinutes: 30,
          blocks: [
            { type: 'heading', level: 2, text: 'Inside the CSS Box Model' },
            {
              type: 'paragraph',
              text: 'Every element in CSS layout occupies four nested layers from inside out: the **Content box** (holding text or media), **Padding** (transparent space breathing inside the element’s background and border), **Border** (visible edge wrapping content and padding), and **Margin** (outer transparent space pushing sibling elements away). Understanding the boundary between padding and margin eliminates messy spacing hacks: padding expands an element’s clickable hit target and inner card room, while margin governs separation between neighboring blocks.',
            },
            {
              type: 'paragraph',
              text: 'By default, CSS uses `box-sizing: content-box`, which leads to one of the most notorious layout traps in frontend development. Under `content-box`, setting `width: 100%; padding: 24px; border: 2px solid;` produces a rendered width of `100% + 52px`, blowing right past container edges and triggering horizontal scrollbars on phones. Declaring the universal reset `*, *::before, *::after { box-sizing: border-box; }` forces padding and border inside the declared `width`, ensuring `width: 100%` stays exactly `100%`.',
            },
            { type: 'heading', level: 2, text: 'Typography Rhythm and Measure' },
            {
              type: 'paragraph',
              text: 'Readable interfaces depend heavily on proportional type sizing, vertical line spacing, and comfortable horizontal line length (often called **measure**). Body prose generally reads best at `1rem` (`16px`–`17px`) with `line-height: 1.55` to `1.65`, giving eyes enough vertical gap to jump accurately from the end of one line back to the start of the next. Headings invert that ratio: large display titles look tight and cohesive around `line-height: 1.15`–`1.25` rather than loose 1.6 spacing.',
            },
            {
              type: 'paragraph',
              text: 'Line length deserves equal care. When prose stretches across a full 1400px desktop monitor, lines exceed 160 characters and force readers to lose their place mid-paragraph. Constraining editorial text containers with `max-width: 65ch` (`ch` equals roughly the width of a `"0"` character in the active font) keeps every paragraph inside the ideal 55–75 character reading sweet spot regardless of font family.',
            },
            { type: 'heading', level: 2, text: 'Color Contrast and Visible Keyboard Focus' },
            {
              type: 'paragraph',
              text: 'Subtle pastel gray text on white cards might look stylish in a quiet studio, yet becomes unreadable on glare-filled phone screens outdoors or for readers with low vision. Under WCAG 2.1 AA standards, normal-sized body text requires at least a **4.5:1** contrast ratio against its background, while large text (`>= 24px`, or `>= 18.66px` bold) and UI boundary indicators require at least **3:1**. Never remove `:focus` outlines without providing an equally unmistakable `:focus-visible` high-contrast ring so keyboard users always see where Tab focus rests.',
            },
            {
              type: 'code',
              title: 'Accessible Box Model & Typographic Base',
              language: 'css',
              code: '*, *::before, *::after {\n  box-sizing: border-box;\n}\n\nbody {\n  margin: 0;\n  font-family: system-ui, -apple-system, sans-serif;\n  font-size: 1rem;\n  line-height: 1.65;\n  color: #0f172a;\n  background: #f8fafc;\n}\n\n.prose-column {\n  max-width: 65ch;\n  padding: 24px;\n}\n\na:focus-visible, button:focus-visible {\n  outline: 3px solid #1d4ed8;\n  outline-offset: 2px;\n}',
            },
            { type: 'heading', level: 2, text: 'Common Mistakes & Margin Collapsing' },
            {
              type: 'paragraph',
              text: 'Watch for vertical margin collapsing: when two vertically stacked paragraphs have `margin-bottom: 16px` and `margin-top: 20px`, CSS merges them into `20px` rather than `36px`. Using consistent one-directional vertical spacing (`margin: 0 0 16px;` or Flex/Grid `gap`) makes spacing predictable. Finally, avoid fixed pixel heights (`height: 280px`) on text cards; if copy translates or wraps to an extra line on mobile, text spills right outside the card border.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Audit Box Sizing, Measure, and AA Contrast',
              instructions: 'Style a 2-card editorial section using `box-sizing: border-box`, internal `padding: 24px`, a `max-width: 65ch` prose column, and `line-height: 1.6` body copy.\n\nInspect both cards in DevTools: check that padding expands the background box without causing horizontal scroll at 375px, and use the built-in DevTools color picker contrast readout to confirm all text and buttons hit >= 4.5:1 contrast.',
              expectedOutcome: 'Zero horizontal scrollbar at 375px, clear internal vs. sibling spacing, readable 60–70ch line widths, and documented >= 4.5:1 WCAG AA contrast scores.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which global declaration ensures declared element widths include padding and borders rather than overflowing 100% containers?',
              options: ['`display: inline-block`', '`*, *::before, *::after { box-sizing: border-box; }`', '`overflow: hidden`'],
              correctIndex: null,
              explanation: '`border-box` includes padding and border widths inside the specified width and height rather than adding them on top.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What CSS property cleanly keeps body prose within the comfortable 55–75 character reading width?',
              options: ['`width: 100vw`', '`max-width: 65ch`', '`letter-spacing: 2px`'],
              correctIndex: null,
              explanation: 'The `ch` unit tracks character measure relative to font metrics, capping reading width cleanly around 65 characters.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What minimum color contrast ratio does WCAG AA require for normal body text?',
              options: ['2.0:1', '3.0:1', '4.5:1'],
              correctIndex: null,
              explanation: 'WCAG AA specifies at least 4.5:1 contrast for normal body copy (and 3:1 for large display headings or active UI boundaries).',
            },
          ],
          summary: 'Predictable `border-box` geometry, constrained prose measure, and verified AA contrast establish immediate visual craft and legibility.',
          takeaways: [
            'Declare `*, *::before, *::after { box-sizing: border-box; }` at the top of every project',
            'Pair `max-width: 65ch` with `line-height: 1.6` for comfortable prose reading',
            'Never strip focus outlines without styling a clear `:focus-visible` indicator',
          ],
          furtherReading: [
            { title: 'MDN: The Box Model', url: 'https://developer.mozilla.org/en-US/docs/Learn/CSS/Building_blocks/The_box_model' },
          ],
          completionCriteria: 'Apply border-box and WCAG AA contrast styling and answer all 3 assessment questions.',
        }),
      ],
    },
    {
      id: 'ph-fe-4',
      position: 4,
      title: 'Layout and Responsive Design',
      summary: 'Architect mobile-first Flexbox rows, CSS Grid multi-column layouts, fluid sizing, and responsive breakpoints.',
      objectives: [
        'Distinguish 1-dimensional Flexbox alignment from 2-dimensional CSS Grid layout tracks',
        'Build responsive navigation bars and toolbars using `gap`, `flex-wrap`, and `min-width: 0`',
        'Construct intrinsic multi-column card grids with `repeat(auto-fit, minmax(..., 1fr))`',
        'Layer mobile-first `min-width` media queries and fluid `clamp()` sizing cleanly',
      ],
      difficulty: 'Intermediate',
      estHours: 4.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-fe-4',
          phaseId: 'ph-fe-4',
          position: 1,
          title: 'Implement a Responsive Header + 3-Column Feature Grid',
          description: 'Create a responsive page layout that stacks cleanly at 375px, switches to 2 columns at 768px, and shows 3 equal-height cards at 1200px.',
          estMinutes: 35,
          instructions: 'Test both 375px and 1440px viewports in DevTools and confirm zero horizontal scroll.',
          expectedOutput: 'Flexbox navigation bar and CSS Grid card grid with zero overflow.',
        }),
      ],
      lessons: [
        buildRedactedLesson({
          id: 'les-fe-4-1',
          position: 1,
          title: 'Flexbox Alignment & Navigation Bars',
          introduction: 'Flexbox solves one-dimensional alignment—distributing navigation links, toolbar controls, badges, and card footers cleanly along a single row or column.',
          objectives: [
            'Control main-axis distribution (`justify-content`) and cross-axis alignment (`align-items`) accurately',
            'Replace brittle margin hacks with container `gap` and `flex-wrap: wrap`',
            'Prevent overflowing long words or titles inside flex items using `min-width: 0`',
            'Align sticky card footers neatly at bottom edges using `flex-direction: column` and `flex: 1`',
          ],
          estMinutes: 30,
          blocks: [
            { type: 'heading', level: 2, text: 'Main Axis vs. Cross Axis Thinking' },
            {
              type: 'paragraph',
              text: 'Before Flexbox, aligning a brand logo on the left and navigation links on the right meant wrestling `float: left`, clearing elements, and calculating fragile negative margins whenever link labels grew longer. Setting `display: flex` on a parent container turns its direct children into flexible items governed along two axes: the **main axis** (controlled by `flex-direction`, defaulting to horizontal `row`) and the **cross axis** (perpendicular to the main axis, defaulting to vertical).',
            },
            {
              type: 'paragraph',
              text: 'Two properties handle ninety percent of everyday alignment: `justify-content` distributes space along the main axis (`flex-start`, `center`, `space-between`), while `align-items` aligns children along the cross axis (`center`, `stretch`, `flex-start`). Switching `flex-direction: column` rotates both axes ninety degrees—so `justify-content` now controls vertical spacing and `align-items` controls horizontal alignment! Keeping that axis rotation clear prevents confusion when aligning icons vertically inside stacked cards.',
            },
            {
              type: 'code',
              title: 'Resilient Responsive Navbar & Equal-Height Card Footer',
              language: 'css',
              code: '.site-header {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 16px 24px;\n  flex-wrap: wrap;\n}\n\n.nav-links {\n  display: flex;\n  align-items: center;\n  gap: 18px;\n  flex-wrap: wrap;\n}\n\n.service-card {\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n}\n\n.service-card-body {\n  flex: 1;\n  min-width: 0;\n}',
            },
            { type: 'heading', level: 2, text: 'Spacing With `gap` and Surviving Narrow Viewports' },
            {
              type: 'paragraph',
              text: 'Always prefer `gap` on the flex container rather than adding `margin-right` on individual links paired with messy `:last-child { margin-right: 0; }` resets. When a row wraps onto two lines on a narrow phone screen, `gap` preserves clean spacing both horizontally and vertically without leaving stray edge margins.',
            },
            {
              type: 'paragraph',
              text: 'Two subtle Flexbox pitfalls catch even experienced developers. First, forgetting `flex-wrap: wrap` forces links or action buttons to squish off-screen past 375px width. Second, flex children default to `min-width: auto`, meaning an unbroken long URL, email address, or code word inside a flex column refuses to shrink below its text width and blows out the viewport. Adding `min-width: 0` (alongside `overflow-wrap: anywhere` where long tokens appear) lets flex children shrink gracefully inside tight screens.',
            },
            { type: 'heading', level: 2, text: 'When Not to Use Flexbox' },
            {
              type: 'paragraph',
              text: 'While Flexbox excels at rows of buttons, header bars, and pushing card action links cleanly to the bottom edge via `flex: 1` on the body wrapper, forcing Flexbox (`flex: 0 0 33.33%`) to imitate strict multi-column page grids gets clumsy once gaps and uneven wrapped trailing cards enter the picture. Whenever alignment requires synchronized columns and rows together, reach for CSS Grid instead.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Build a Wrapping Flexbox Header and Card Action Row',
              instructions: 'Build an HTML/CSS header containing a brand mark on the left and 4 navigation links plus 1 CTA button on the right using `display: flex`, `justify-content: space-between`, `align-items: center`, `gap`, and `flex-wrap: wrap`.\n\nResize DevTools down to 360px and verify links wrap smoothly onto a clean second line without overflowing horizontally or touching screen edges.',
              expectedOutcome: 'Header stays centered on desktop, wraps evenly with clear gaps at 360px, and exhibits zero horizontal overflow.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which Flexbox property aligns child items along the perpendicular cross axis (for example, vertically centering links inside a horizontal navbar)?',
              options: ['`justify-content`', '`align-items`', '`flex-wrap`'],
              correctIndex: null,
              explanation: '`align-items` governs the cross axis (vertical in default `row` mode), whereas `justify-content` distributes space along the main axis.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why is `min-width: 0` often needed on flex children containing long unbroken emails or headings?',
              options: ['Flex items default to `min-width: auto` and refuse to shrink narrower than long unbroken content', 'It disables `flex-wrap`', 'It converts Flexbox into CSS Grid'],
              correctIndex: null,
              explanation: 'Overriding `min-width: auto` with `min-width: 0` lets flex items shrink inside narrow viewports so long tokens wrap instead of overflowing.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why should flex layouts use container `gap` instead of child `margin-right` rules?',
              options: ['`gap` applies strictly between adjacent items and wrapped rows with zero trailing edge margins', 'Browsers ignore margins on buttons', '`gap` speeds up DNS lookups'],
              correctIndex: null,
              explanation: '`gap` cleanly spaces sibling items both inline and across wrapped rows without `:last-child` cleanup hacks.',
            },
          ],
          summary: 'Flexbox handles 1-dimensional rows, navbars, and vertical card alignment cleanly when paired with `gap`, `flex-wrap`, and `min-width: 0`.',
          takeaways: [
            '`justify-content` controls the main axis; `align-items` controls the cross axis',
            'Always enable `flex-wrap: wrap` and `gap` on responsive navigation and button rows',
            'Add `min-width: 0` inside flex cards so long strings wrap cleanly on 360px viewports',
          ],
          furtherReading: [
            { title: 'MDN: Basic Concepts of Flexbox', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_flexible_box_layout/Basic_concepts_of_flexbox' },
          ],
          completionCriteria: 'Build a wrapping responsive header and pass all 3 assessment questions.',
        }),
        buildRedactedLesson({
          id: 'les-fe-4-2',
          position: 2,
          title: 'CSS Grid, Fluid Sizing, and Mobile-First Breakpoints',
          introduction: 'CSS Grid orchestrates rows and columns simultaneously—and combined with `clamp()` and mobile-first media queries, lets layouts scale naturally from phones to wide desktop monitors.',
          objectives: [
            'Create intrinsic multi-column card grids using `repeat(auto-fit, minmax(260px, 1fr))`',
            'Write mobile-first CSS layered upward via `@media (min-width: ...)` breakpoints',
            'Use fluid `clamp()` typography and spacing to remove abrupt visual jumps',
            'Combine CSS Grid macro page tracks cleanly with Flexbox component internals',
          ],
          estMinutes: 32,
          blocks: [
            { type: 'heading', level: 2, text: 'Two-Dimensional Architecture With CSS Grid' },
            {
              type: 'paragraph',
              text: 'Whereas Flexbox asks child items how wide they want to be, CSS Grid lets the parent container establish explicit column and row tracks from the outside in. Using the `fr` unit (a fraction of remaining free space after gaps are subtracted), `grid-template-columns: 280px 1fr;` builds a rock-solid sidebar plus fluid main column in one rule. Even better, `repeat(auto-fit, minmax(260px, 1fr))` tells the browser: fit as many columns per row as can stay at least `260px` wide, and share leftover space equally (`1fr`)—automatically shifting from 1 column on phones to 2 on tablets and 3+ on desktops without a single media query.',
            },
            {
              type: 'code',
              title: 'Intrinsic Card Grid & Fluid Typography',
              language: 'css',
              code: '.services-grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));\n  gap: 20px;\n}\n\n.hero-title {\n  font-size: clamp(1.85rem, 3.2vw + 1rem, 3rem);\n  line-height: 1.15;\n}\n\n/* Mobile-first two-column layout enhancement */\n.page-layout {\n  display: grid;\n  grid-template-columns: 1fr;\n  gap: 28px;\n}\n\n@media (min-width: 900px) {\n  .page-layout {\n    grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);\n  }\n}',
            },
            { type: 'heading', level: 2, text: 'Mobile-First Breakpoints & Fluid `clamp()`' },
            {
              type: 'paragraph',
              text: 'Writing base CSS for single-column mobile devices first—then adding progressive multi-column rules inside `@media (min-width: 768px)` and `@media (min-width: 1024px)`—keeps stylesheets dramatically shorter and faster on phones. Desktop-first CSS (`max-width`) forces you to write complex multi-column layout rules first and then laboriously undo floats, paddings, and column spans downward for smaller screens.',
            },
            {
              type: 'paragraph',
              text: 'Adding `clamp(min, preferred, max)` pairs seamlessly with mobile-first grids. For hero headings or section padding, `clamp(1.75rem, 3vw + 1rem, 3rem)` scales typography smoothly with viewport width while enforcing safe minimum and maximum bounds—preserving accessibility zoom (`rem` inside preferred calculation ensures zooming in/out still scales text proportionally!).',
            },
            { type: 'heading', level: 2, text: 'Common Responsive Layout Mistakes' },
            {
              type: 'paragraph',
              text: 'Two traps break otherwise clean Grid layouts. First, setting `minmax(360px, 1fr)` causes overflow on 320px–350px narrow phones because the minimum track exceeds viewport width—either cap minimums around `240px–260px` or use `minmax(min(280px, 100%), 1fr)`. Second, hardcoding fixed heights (`height: 320px`) on Grid cards clips overflow text or breaks symmetry across columns; let content determine card height while letting Grid align equal row heights automatically.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Build a Responsive Auto-Fit Grid & Sidebar Breakpoint',
              instructions: 'Implement a 6-card services section using `repeat(auto-fit, minmax(250px, 1fr))` paired with a `.page-layout` wrapper that stacks 1 column by default and switches to main + sidebar at `@media (min-width: 900px)`.\n\nTest in DevTools Device Mode at 375px, 768px, and 1280px widths, confirming smooth reflow, balanced card heights per row, and zero horizontal overflow.',
              expectedOutcome: 'Cards transition cleanly across 1 -> 2 -> 3 columns without overflowing narrow 375px screens, and `clamp()` keeps hero titles proportional.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What does `repeat(auto-fit, minmax(260px, 1fr))` inside CSS Grid ensure?',
              options: ['Columns shrink down to 120px on wide desktops', 'Each track stays at least 260px wide and expands equally to fill remaining row width', 'Only 2 columns can ever render'],
              correctIndex: null,
              explanation: '`minmax(260px, 1fr)` prevents squished cards while sharing leftover horizontal space cleanly across available tracks.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why is mobile-first CSS (`@media (min-width: ...)`) cleaner than desktop-first (`@media (max-width: ...)`)?',
              options: ['Mobile browsers ignore `max-width` queries', 'Single-column defaults are naturally simple, so widening screens only layers additions rather than undoing complex layouts', 'Desktop browsers disallow Grid'],
              correctIndex: null,
              explanation: 'Building upward from clean stacked defaults minimizes override bloat and ensures narrow devices receive lean baseline rules.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What happens on a 320px screen if a Grid specifies `grid-template-columns: repeat(auto-fit, minmax(360px, 1fr))`?',
              options: ['The browser automatically shrinks cards to 300px', 'The 360px minimum exceeds the 320px viewport, triggering unwanted horizontal scroll', 'The grid hides automatically'],
              correctIndex: null,
              explanation: 'Use `minmax(min(260px, 100%), 1fr)` so minimum column widths never exceed narrow viewport dimensions.',
            },
          ],
          summary: 'Modern CSS Grid, `clamp()`, and mobile-first `min-width` queries eliminate fragile layout hacks across screen sizes.',
          takeaways: [
            'Use Grid for 2D rows + columns and Flexbox for 1D rows or column internals',
            'Start mobile-first and layer multi-column tracks with `@media (min-width: ...)`',
            'Avoid fixed pixel heights on cards and test at 360px–375px early',
          ],
          furtherReading: [
            { title: 'MDN: CSS Grid Layout', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout' },
          ],
          completionCriteria: 'Build and test the responsive Grid layout across 3 viewports and answer all 3 assessment questions.',
        }),
      ],
    },
  ];
}

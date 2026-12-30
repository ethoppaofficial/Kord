/**
 * Legacy curriculum seed data (test-only; not the live catalogue): frontendLessons2.js. Exports: buildFrontendPhasesPart2.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
/**
 * Frontend Development Foundations — Modules 5–8 Lesson Chapters (8 lessons)
 * JavaScript Fundamentals, DOM Manipulation, Forms & Validation, Integration & Deployment.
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
export function buildFrontendPhasesPart2(buildLesson, buildActivity) {
  // Same runtime builder, typed for the redacted (`correctIndex: null`) inputs above.
  const buildRedactedLesson = /** @type {RedactedBuildLesson} */ (/** @type {unknown} */ (buildLesson));
  return [
    {
      id: 'ph-fe-5',
      position: 5,
      title: 'JavaScript Fundamentals',
      summary: 'Master variables, data types, functions, arrays, objects, conditionals, and immutable array transformations.',
      objectives: [
        'Write pure functions using `const`/`let`, guard clauses, and strict equality (`===`)',
        'Model domain records using structured JavaScript objects and clean destructuring',
        'Transform collections cleanly via `.filter()`, `.map()`, `.find()`, and `.reduce()` without mutation',
      ],
      difficulty: 'Intermediate',
      estHours: 4.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-fe-5',
          phaseId: 'ph-fe-5',
          position: 1,
          title: 'Write a Service Catalogue Filter & Price Calculator',
          description: 'Given an array of 6 service packages, write pure JS functions to filter by category, format prices, and compute total selected quote cost.',
          estMinutes: 30,
          instructions: 'Use const, .filter(), .map(), and .reduce() without mutating the source array.',
          expectedOutput: 'Three pure JS helper functions tested with sample objects.',
        }),
      ],
      lessons: [
        buildRedactedLesson({
          id: 'les-fe-5-1',
          position: 1,
          title: 'Values, Scope, Conditionals, and Functions',
          introduction: 'JavaScript turns static documents into responsive software by expressing clear business rules, data formatting, and reusable pure transformations.',
          objectives: [
            'Choose `const` by default and reserve `let` strictly for intentional reassignment',
            'Prevent type-coercion surprises by using strict equality (`===` and `!==`) exclusively',
            'Simplify nested conditionals into clean readable functions with early guard returns',
            'Differentiate primitive values from reference objects and avoid accidental side effects',
          ],
          estMinutes: 30,
          blocks: [
            { type: 'heading', level: 2, text: 'Predictable Bindings: `const`, `let`, and Scope' },
            {
              type: 'paragraph',
              text: 'Every bug in growing JavaScript programs traces back to unexpected variable changes or hidden state. Modern JavaScript avoids legacy `var`—whose function-level hoisting leaks variables out of `if` and `for` blocks—in favor of block-scoped `const` and `let`. Always reach for `const` first: it signals to any reader that the binding will not be reassigned to a different value, making control flow instantly easier to trace. Use `let` strictly when a loop counter, accumulator, or state flag genuinely needs reassignment.',
            },
            {
              type: 'paragraph',
              text: 'Understanding primitive vs. object types clarifies what `const` protects. Numbers, strings, booleans, `null`, and `undefined` are primitives passed by value. Objects and arrays are held by reference, meaning `const settings = { theme: "light" }` prevents reassigning `settings = {}` while still allowing property mutations inside the object unless you copy deliberately via `{ ...settings, theme: "dark" }`. Embracing non-mutating copies keeps UI state vastly easier to debug.',
            },
            { type: 'heading', level: 2, text: 'Strict Equality and Guard-Clause Functions' },
            {
              type: 'paragraph',
              text: 'JavaScript’s loose equality (`==`) silently coerces types before comparing—producing famous surprises such as `"" == 0` (`true`) or `"5" == 5` (`true`). Using strict equality (`===` and `!==`) requires both value and type to match, eliminating subtle validation bugs when comparing numeric quantities against text input strings (always convert text inputs intentionally with `Number(rawValue)` and validate `Number.isFinite(n)`).',
            },
            {
              type: 'paragraph',
              text: 'Clean functions keep logic flat and testable. Rather than nesting three layers of `if / else` blocks inside a pricing calculator, place **early guard clauses** at the top of the function to handle invalid inputs (`basePrice < 0`, missing items) right away, leaving the happy-path calculation unindented and crystal clear.',
            },
            {
              type: 'code',
              title: 'Pure Discount Calculator Function With Guard Clauses',
              language: 'javascript',
              code: 'function calculatePackageTotal(basePrice, quantity = 1) {\n  if (!Number.isFinite(basePrice) || basePrice < 0) return 0;\n  if (!Number.isInteger(quantity) || quantity < 1) return 0;\n\n  const subtotal = basePrice * quantity;\n  const discountRate = quantity >= 3 ? 0.1 : 0;\n  return Math.round(subtotal * (1 - discountRate));\n}',
            },
            { type: 'heading', level: 2, text: 'Common Beginner Mistakes & Debugging Habits' },
            {
              type: 'paragraph',
              text: 'Watch closely for `NaN` (Not-a-Number) propagation when arithmetic runs on empty strings or `undefined`, and remember that `typeof null === "object"` is an old language quirk—check `value === null` explicitly. Keeping functions pure (returning a value strictly from arguments rather than mutating globals) lets you test edge cases like zero quantity or negative inputs directly in the browser console in seconds.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Write and Test Pure Pricing & Formatting Functions',
              instructions: 'Author two pure functions in `scripts/pricing.js`: (1) `calculatePackageTotal(basePrice, quantity)` handling invalid negative or non-integer inputs cleanly via early guard returns, and (2) `formatCurrency(amount, currency = "USD")` returning readable formatted output.\n\nTest both in Node or browser DevTools Console against valid inputs, `0`, `-15`, `"abc"`, and `null`, logging expected vs. actual results.',
              expectedOutcome: 'Zero exceptions or `NaN` leaks across invalid inputs; clean guard clauses keep nesting flat; valid calculations match hand-verified arithmetic.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why should modern JavaScript prefer `===` over `==` across application conditionals?',
              options: ['`===` runs faster animations', '`===` compares both value and data type strictly without silent type coercion bugs', '`==` only compares strings'],
              correctIndex: null,
              explanation: 'Strict equality prevents subtle coercion pitfalls like `"0" == false` or `"" == 0` evaluating unexpectedly to `true`.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What is the primary readability benefit of placing guard clauses at the start of a function?',
              options: ['Eliminates the need for `return` statements', 'Handles invalid edge cases early and keeps the core logic flat without deep `if/else` nesting', 'Automatically persists values to `localStorage`'],
              correctIndex: null,
              explanation: 'Early returns fail gracefully upfront so the primary happy path stays clear and unnested.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which statement accurately describes `const item = { price: 20 }`?',
              options: ['The `item` binding cannot be reassigned to a new object, though properties inside `{ ... }` stay mutable unless copied', 'Its properties become deeply frozen automatically', 'It behaves identically to `var`'],
              correctIndex: null,
              explanation: '`const` locks the variable binding reference, not deep immutability of object properties.',
            },
          ],
          summary: 'Clean `const`-first scoping, strict equality checks, and early guard clauses keep business rules predictable and bug-resistant.',
          takeaways: [
            'Default to `const` and avoid legacy `var` completely',
            'Validate numbers explicitly (`Number.isFinite`) and compare via `===`',
            'Use early guard clauses to flatten nested conditionals',
          ],
          furtherReading: [
            { title: 'MDN: JavaScript First Steps', url: 'https://developer.mozilla.org/en-US/docs/Learn/JavaScript/First_steps' },
          ],
          completionCriteria: 'Implement pure calculator/formatter functions with edge-case tests and pass all 3 questions.',
        }),
        buildRedactedLesson({
          id: 'les-fe-5-2',
          position: 2,
          title: 'Objects, Arrays, and Declarative Array Methods',
          introduction: 'Real web applications store catalogues, bookings, and user tasks as arrays of structured objects and transform them cleanly into UI state.',
          objectives: [
            'Model domain records cleanly with objects and object destructuring',
            'Select `.filter()`, `.map()`, `.find()`, and `.reduce()` accurately for distinct tasks',
            'Prevent subtle state corruption caused by mutating methods such as `.sort()` in place',
            'Chain declarative transforms clearly without sacrificing readability',
          ],
          estMinutes: 32,
          blocks: [
            { type: 'heading', level: 2, text: 'Modeling Data as Arrays of Objects' },
            {
              type: 'paragraph',
              text: 'Frontend interfaces rarely operate on lone isolated strings. A service directory, shopping cart, or lesson module list arrives as an **array of structured objects**, each carrying consistent keys (`id`, `name`, `category`, `price`, `active`). Using explicit object keys alongside destructuring (`const { name, price } = service`) makes code self-documenting compared to guessing what `row[2]` meant in an unlabeled nested array.',
            },
            {
              type: 'paragraph',
              text: 'Instead of writing verbose imperative `for (let i = 0; ...)` loops pushing into temporary empty arrays everywhere, modern JavaScript expresses intent directly through declarative array methods. Each declarative method answers a specific question cleanly, making bugs obvious at a glance.',
            },
            {
              type: 'table',
              title: 'Core Declarative Array Methods',
              headers: ['Method', 'Purpose', 'Returns', 'Mutates Source?'],
              rows: [
                ['`.filter(fn)`', 'Keep elements matching predicate', 'New subset array', 'No'],
                ['`.map(fn)`', 'Transform every element 1-to-1', 'New array of equal length', 'No'],
                ['`.find(fn)`', 'Locate first matching item', 'First match or `undefined`', 'No'],
                ['`.reduce(fn, init)`', 'Aggregate collection into single summary/sum', 'Single accumulated value', 'No'],
                ['`.sort(fn)`', 'Reorder elements (WATCH OUT)', 'Same array reference', 'YES — always copy with `.slice()` first!'],
              ],
            },
            {
              type: 'code',
              title: 'Safe Immutable Filtering, Sorting, and Summation',
              language: 'javascript',
              code: 'const services = [\n  { id: "s1", name: "Brand Audit", category: "Strategy", price: 450 },\n  { id: "s2", name: "Landing Page", category: "Web", price: 1200 },\n  { id: "s3", name: "Speed Fix", category: "Web", price: 600 }\n];\n\nconst webByPrice = services\n  .filter(({ category }) => category === "Web")\n  .slice()\n  .sort((a, b) => a.price - b.price);\n\nconst webTotal = webByPrice.reduce((sum, { price }) => sum + price, 0);\nconst labels = webByPrice.map(({ name, price }) => `${name} ($${price})`);',
            },
            { type: 'heading', level: 2, text: 'Avoiding Accidental Mutation & Undefined Crashes' },
            {
              type: 'paragraph',
              text: 'Two traps catch beginners using array helpers. First, `.sort()` mutates the array **in place**, silently scrambling the original source list used by other UI panels unless you clone first with `[...items].sort(...)` or `items.slice().sort(...)` (or `.toSorted()` in modern engines). Second, `.find()` returns `undefined` when no element matches—accessing `matched.price` without an `if (!matched)` check crashes the script with a `TypeError`. Always guard optional `.find()` results cleanly.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Build an Immutable Service Catalogue Pipeline',
              instructions: 'Using an array of 6 service package objects (`id`, `name`, `category`, `price`, `estDays`), write functions that: (1) return all services in a chosen category sorted ascending by `price` without mutating the original array, (2) compute combined cost via `.reduce()`, and (3) safely look up a package by `id` returning `null` if absent.\n\nVerify `services[0]` stays untouched after sorting.',
              expectedOutcome: 'Source array order remains unchanged after sorted queries, missing ID lookups fail gracefully without throwing TypeError, and totals sum accurately.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which array method returns a brand-new array containing only items matching a boolean condition without modifying the original array?',
              options: ['`.forEach()`', '`.filter()`', '`.sort()`'],
              correctIndex: null,
              explanation: '`.filter()` builds a new array containing matching items safely, whereas `.sort()` mutates in place and `.forEach()` returns `undefined`.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What happens if you sort a shared `services` array directly via `services.sort((a, b) => a.price - b.price)`?',
              options: ['JavaScript creates a shallow copy automatically', 'It mutates the original `services` array in place, affecting every component reading it', 'It strips non-numeric keys'],
              correctIndex: null,
              explanation: 'Clone first via `.slice().sort(...)` or spread `[...services].sort(...)` to preserve source array ordering.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why must code check the return value of `items.find((x) => x.id === targetId)` before reading properties like `.title`?',
              options: ['`.find()` returns an empty array `[]` when nothing matches', '`.find()` returns `undefined` on no match, so reading `.title` throws a runtime `TypeError`', '`.find()` executes asynchronously'],
              correctIndex: null,
              explanation: 'Checking `if (!match) return null;` prevents uncaught runtime crashes when items are missing.',
            },
          ],
          summary: 'Declarative `.filter()`, `.map()`, `.find()`, and `.reduce()` pipelines express data transformations clearly when paired with non-mutating copies.',
          takeaways: [
            'Clone via `[...arr]` or `.slice()` before calling `.sort()`',
            'Always handle `undefined` when consuming `.find()` results',
            'Pick `.map()` for 1-to-1 transforms and `.forEach()` strictly for side effects',
          ],
          furtherReading: [
            { title: 'MDN: Array.prototype.map()', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/map' },
          ],
          completionCriteria: 'Implement the immutable catalogue pipeline and pass all 3 assessment questions.',
        }),
      ],
    },
    {
      id: 'ph-fe-6',
      position: 6,
      title: 'DOM Manipulation',
      summary: 'Select elements, attach event listeners, delegate dynamic click events, and update UI state safely without XSS.',
      objectives: [
        'Query DOM nodes safely and synchronize visual CSS state with semantic ARIA attributes',
        'Prevent Cross-Site Scripting (XSS) by choosing `textContent` or strict escaping over raw `innerHTML`',
        'Use event delegation (`e.target.closest()`) so dynamic lists avoid duplicate listener leaks',
        'Structure state-driven rendering cleanly (`State -> Render -> Delegated Event`)',
      ],
      difficulty: 'Intermediate',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-fe-6',
          phaseId: 'ph-fe-6',
          position: 1,
          title: 'Build an Interactive FAQ Accordion & Category Filter',
          description: 'Wire vanilla JS click handlers that toggle aria-expanded on FAQ items and filter visible service cards dynamically.',
          estMinutes: 30,
          instructions: 'Update both the visual state and aria-expanded attribute when toggling an accordion row.',
          expectedOutput: 'Interactive FAQ accordion and category filter working with keyboard and mouse.',
        }),
      ],
      lessons: [
        buildRedactedLesson({
          id: 'les-fe-6-1',
          position: 1,
          title: 'Querying Nodes, Events, and Accessible State Updates',
          introduction: 'The DOM API bridges static HTML and live interaction—letting scripts respond cleanly to clicks, keyboard controls, and UI state transitions without security holes.',
          objectives: [
            'Locate elements reliably using `document.querySelector` and defensive null guards',
            'Bind `addEventListener` handlers cleanly without inline `onclick` HTML attributes',
            'Synchronize visual state classes with `aria-expanded` and `hidden` attributes',
            'Defend against Cross-Site Scripting (XSS) by using `textContent` for dynamic user strings',
          ],
          estMinutes: 30,
          blocks: [
            { type: 'heading', level: 2, text: 'Querying Elements and Clean Event Binding' },
            {
              type: 'paragraph',
              text: 'Browser scripts interact with the live page through the **Document Object Model (DOM)**. Using `document.querySelector("#menu-toggle")` selects the first element matching any CSS selector, while `querySelectorAll(".faq-btn")` returns a static `NodeList` you can iterate with `.forEach()`. Always guard DOM lookups (`if (!toggleBtn || !drawer) return;`) so reusing a shared script on a page without that specific widget fails gracefully instead of halting every script below it.',
            },
            {
              type: 'paragraph',
              text: 'Bind interactions cleanly in JavaScript with `addEventListener("click", handler)` rather than legacy inline HTML attributes (`onclick="openMenu()"`). Keeping listeners in JS preserves separation of concerns, prevents global namespace clutter, and lets you remove or inspect listeners cleanly. Just as important, pair every visual class toggle with corresponding semantic state updates: toggling a drawer or FAQ answer must also update `aria-expanded="true"`/`"false"` on the trigger button and `hidden` on the collapsible panel so assistive users hear whether the region opened or closed.',
            },
            {
              type: 'code',
              title: 'Accessible Toggle Pattern & Safe Text Injection',
              language: 'javascript',
              code: 'const toggleBtn = document.querySelector("#menu-toggle");\nconst navDrawer = document.querySelector("#mobile-nav");\n\nif (toggleBtn && navDrawer) {\n  toggleBtn.addEventListener("click", () => {\n    const isOpen = navDrawer.classList.toggle("is-open");\n    toggleBtn.setAttribute("aria-expanded", String(isOpen));\n  });\n}\n\n// Safe user-submitted name rendering:\nconst greeting = document.querySelector("#greeting-text");\nif (greeting) {\n  greeting.textContent = `Welcome back, ${submittedName}`; // Never raw innerHTML!\n}',
            },
            { type: 'heading', level: 2, text: 'Why `textContent` Protects Against XSS' },
            {
              type: 'paragraph',
              text: 'One of the gravest security mistakes in frontend code is concatenating user-supplied text (comments, search queries, form names) straight into `element.innerHTML = userInput`. Whenever `innerHTML` receives strings containing malicious markup or event handlers, the browser executes attacker JavaScript inside your user’s session—known as **Cross-Site Scripting (XSS)**. Always assign untrusted or plain text values via `element.textContent = userInput` (or build nodes with `document.createElement`), which guarantees browsers treat `<` and `>` strictly as literal characters.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Wire an Accessible FAQ Toggle & Safe Text Preview',
              instructions: 'Build an FAQ disclosure item with `<button type="button" aria-expanded="false" aria-controls="ans-1">` controlling `<div id="ans-1" hidden>`. Write JS toggling both `hidden` and `aria-expanded` cleanly.\n\nAlso add a live text preview input that renders user typing into a heading using `.textContent`, testing that typing `<b>test</b>` or a script string renders literally as harmless text rather than parsed HTML.',
              expectedOutcome: 'Button updates `aria-expanded` accurately on each click/Enter press, and raw markup typed into the preview input prints strictly as plain literal characters.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which DOM assignment safely renders user-submitted text without risking Cross-Site Scripting (XSS)?',
              options: ['`card.innerHTML = userText`', '`card.textContent = userText`', '`document.write(userText)`'],
              correctIndex: null,
              explanation: '`textContent` never parses HTML tags or executable attributes, displaying special characters strictly as literal text.',
            },
            {
              type: 'knowledge_check',
              prompt: 'When toggling an accordion panel open with JavaScript, what attribute should update on the trigger `<button>` for screen readers?',
              options: ['`tabindex="99"`', '`aria-expanded="true"` / `"false"`', '`placeholder="open"`'],
              correctIndex: null,
              explanation: 'Synchronizing `aria-expanded` communicates live disclosure state reliably to assistive technology users.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why should scripts check `if (!btn) return;` after `document.querySelector(...)`?',
              options: ['To prevent uncaught null `TypeError` crashes when scripts load on pages lacking that optional component', 'To delete unused CSS rules', 'To enable event bubbling'],
              correctIndex: null,
              explanation: 'Defensive guards prevent missing optional widgets on secondary pages from breaking downstream JavaScript.',
            },
          ],
          summary: 'Defensive DOM queries, `aria-expanded` synchronization, and `textContent` rendering keep interactive widgets accessible and immune to XSS.',
          takeaways: [
            'Always use `textContent` (or strict HTML escaping) instead of raw `innerHTML` for dynamic strings',
            'Synchronize `aria-expanded` and `hidden` alongside CSS classes on expandable widgets',
            'Guard `querySelector` calls before attaching listeners',
          ],
          furtherReading: [
            { title: 'MDN: Introduction to the DOM', url: 'https://developer.mozilla.org/en-US/docs/Web/API/Document_Object_Model/Introduction' },
          ],
          completionCriteria: 'Build the accessible disclosure toggle with safe `textContent` output and pass all 3 questions.',
        }),
        buildRedactedLesson({
          id: 'les-fe-6-2',
          position: 2,
          title: 'Event Delegation & Dynamic Rendering Loops',
          introduction: 'Instead of attaching dozens of individual click listeners that break every time a list updates, attach one delegated listener to a stable parent container.',
          objectives: [
            'Explain DOM event bubbling and how `e.target.closest()` catches nested button clicks cleanly',
            'Architect State -> Render -> Delegated Event loops without storing truth inside DOM text',
            'Preserve user focus and avoid duplicate listener accumulation across re-renders',
            'Build clean category filtering and live list updates with `data-*` attributes',
          ],
          estMinutes: 30,
          blocks: [
            { type: 'heading', level: 2, text: 'How Event Bubbling Powers Delegation' },
            {
              type: 'paragraph',
              text: 'Suppose you render a filterable grid of twelve service cards, each containing an "Add to Quote" button with a nested icon `<span>`. If you attach click listeners directly onto each button inside your render loop, every re-render either forgets to bind newly created buttons or stacks duplicate listeners onto surviving containers. **Event Delegation** solves both headaches cleanly by taking advantage of **event bubbling**: when a user clicks a button, that click event bubbles upward through its parent card, list container, `<main>`, and `document`.',
            },
            {
              type: 'paragraph',
              text: 'By placing a single `addEventListener("click", ...)` on a stable parent wrapper (like `<div id="services-container">`) that never gets wiped during re-renders, one listener handles twelve or two thousand cards effortlessly. Inside that handler, call `const btn = e.target.closest("[data-select-id]");`—crucially using `.closest()` rather than checking `e.target` directly! If the user clicked a nested `<span>` or bold text inside the `<button>`, `e.target` points to that inner `<span>`, whereas `.closest("[data-select-id]")` climbs upward accurately to the button carrying the `data-select-id` attribute.',
            },
            {
              type: 'code',
              title: 'State -> Render -> Delegated Event Architecture',
              language: 'javascript',
              code: 'let activeCategory = "all";\nconst filterBar = document.querySelector("#filter-bar");\nconst listRoot = document.querySelector("#services-list");\n\nfunction renderServices() {\n  const visible = activeCategory === "all"\n    ? allServices\n    : allServices.filter((s) => s.category === activeCategory);\n  listRoot.replaceChildren(...visible.map(buildServiceCardNode));\n}\n\nfilterBar?.addEventListener("click", (e) => {\n  const tab = e.target.closest("[data-category]");\n  if (!tab) return;\n  activeCategory = tab.dataset.category || "all";\n  renderServices();\n});',
            },
            { type: 'heading', level: 2, text: 'Keeping State in JavaScript, Not Inside the DOM' },
            {
              type: 'paragraph',
              text: 'A classic beginner anti-pattern is treating DOM nodes as the database—parsing `"$1,200"` back out of a card heading string to recalculate totals. Text formatted for human eyes (`$1,200`) invites brittle string parsing bugs. Keep canonical state strictly inside plain JavaScript variables (`activeCategory`, `selectedIds`), and treat `render()` as a pure one-way projection of that state into DOM nodes via `replaceChildren` or sanitized templates.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Build a Delegated Category Filter Toolbar',
              instructions: 'Implement a filter bar with 3 category `<button data-category="...">` controls and a container `#services-list` rendering service cards from a JS array.\n\nBind ONE delegated click listener on the parent `#filter-bar` using `e.target.closest("[data-category]")`, update `activeCategory`, re-render `#services-list` via `document.createElement` + `textContent` + `replaceChildren`, and toggle `aria-pressed="true"` on the active filter button.',
              expectedOutcome: 'Clicking filter buttons (including nested text spans inside buttons) filters rendered cards cleanly without duplicate listeners or unsafe HTML strings.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why should a delegated click handler inspect `e.target.closest("[data-action]")` instead of checking `e.target.dataset.action` directly?',
              options: ['Because `e.target` might be a nested `<span>` or icon inside the button rather than the button itself', 'Because `closest()` stops event bubbling permanently', 'Because `dataset` only works on `<input>` tags'],
              correctIndex: null,
              explanation: 'Clicking child text or icons inside a button makes that child `e.target`; `.closest()` climbs safely up to the button element.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Where should canonical application state (such as `activeCategory` or `selectedIds`) live in interactive vanilla JS UIs?',
              options: ['Encoded inside CSS class strings', 'In clean JavaScript state variables that drive deterministic `render()` passes', 'Stored in visual `<p>` text read back with `split("$")`'],
              correctIndex: null,
              explanation: 'Deriving UI deterministically from JS state avoids brittle DOM text scraping and synchronization bugs.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What problem does delegating events onto a stable parent container solve when dynamic lists re-render?',
              options: ['Prevents forgetting to bind newly added rows and eliminates accumulating duplicate listeners', 'Disables keyboard navigation automatically', 'Converts synchronous loops to Promises'],
              correctIndex: null,
              explanation: 'Because the parent container persists across inner re-renders, a single listener continues catching events for all updated children.',
            },
          ],
          summary: 'State-driven rendering paired with single-parent event delegation scales cleanly without memory leaks or broken dynamic clicks.',
          takeaways: [
            'Bind one delegated listener on a stable parent container using `e.target.closest(...)`',
            'Keep source-of-truth state in JavaScript variables rather than scraping formatted DOM text',
            'Build DOM nodes cleanly via `createElement` and `textContent` or `replaceChildren`',
          ],
          furtherReading: [
            { title: 'MDN: Event Bubbling', url: 'https://developer.mozilla.org/en-US/docs/Learn/JavaScript/Building_blocks/Event_bubbling' },
          ],
          completionCriteria: 'Build the delegated category filter and answer all 3 assessment questions.',
        }),
      ],
    },
    {
      id: 'ph-fe-7',
      position: 7,
      title: 'Forms and Validation',
      summary: 'Design accessible HTML forms with paired labels, native constraints, custom JS validation, and clear inline feedback.',
      objectives: [
        'Connect every `<input>`, `<select>`, and `<textarea>` explicitly to a persistent `<label for="...">`',
        'Choose semantic input types (`email`, `tel`, `url`) for accurate mobile keyboard ergonomics',
        'Implement custom inline JavaScript validation using `e.preventDefault()` and `aria-describedby`',
      ],
      difficulty: 'Intermediate',
      estHours: 3.0,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-fe-7',
          phaseId: 'ph-fe-7',
          position: 1,
          title: 'Create a Validated Business Inquiry Form',
          description: 'Build a contact/quote form checking name length, valid email format, service selection, and 20+ character message with inline field errors.',
          estMinutes: 30,
          instructions: 'Prevent default submission on invalid input, focus the first invalid field, and show a confirmation banner on success.',
          expectedOutput: 'Accessible contact form with inline errors and live submission confirmation.',
        }),
      ],
      lessons: [
        buildRedactedLesson({
          id: 'les-fe-7-1',
          position: 1,
          title: 'Accessible Form Structure & Native Input Types',
          introduction: 'Well-structured HTML forms optimize mobile typing speed, autofill accuracy, and screen-reader clarity before a single line of JavaScript executes.',
          objectives: [
            'Pair visible `<label for="...">` elements with every form control cleanly',
            'Select semantic input types (`email`, `tel`, `number`, `url`) and `autocomplete` hints',
            'Group related radio buttons or checkboxes semantically inside `<fieldset>` and `<legend>`',
            'Ensure error feedback never relies strictly on red borders without clear explanatory text',
          ],
          estMinutes: 25,
          blocks: [
            { type: 'heading', level: 2, text: 'Visible Labels Beat Vanishing Placeholders' },
            {
              type: 'paragraph',
              text: 'Forms are where websites either convert interested visitors or lose them through avoidable friction. The single most common accessibility and UX error in form design is omitting `<label>` tags in favor of `placeholder="Full name"`. The moment a user taps inside a placeholder-only field, the hint disappears—forcing anyone distracted mid-form (or relying on browser autofill) to delete their entry just to check what the box asked for. Screen readers also treat placeholder attributes inconsistently compared to explicit `<label for="client-email">` pairings.',
            },
            {
              type: 'paragraph',
              text: 'Binding `<label for="client-email">` directly to `<input id="client-email" type="email" autocomplete="email" required />` delivers three instant benefits: clicking anywhere on the label text focuses the input (expanding tap area cleanly), assistive technologies announce the field prompt reliably, and `type="email"` surfaces the `@` key right on phone touch keyboards while `autocomplete` accelerates safe entry.',
            },
            { type: 'heading', level: 2, text: 'Grouping Controls and Designing Clear Error States' },
            {
              type: 'paragraph',
              text: 'When presenting radio options (like selecting Preferred Contact Method: Email vs. Phone) or multi-checkbox choices, wrap the group inside `<fieldset>` with an explicit `<legend>` summarizing the shared question. Without `<fieldset><legend>`, screen-reader users jumping between radio buttons hear `"Phone"` without hearing what question `"Phone"` answers. Finally, reserve native HTML attributes (`required`, `minlength`, `type="email"`) as structural baselines, and always communicate errors through visible adjacent text rather than color alone—red outlines invisible to color-vision-deficient users leave people guessing what failed.',
            },
            {
              type: 'code',
              title: 'Accessible Form Field With Inline Error Slot',
              language: 'html',
              code: '<div class="field-group">\n  <label for="inq-email">Work email</label>\n  <input\n    id="inq-email"\n    name="email"\n    type="email"\n    autocomplete="email"\n    aria-describedby="inq-email-error"\n    required\n  />\n  <p id="inq-email-error" class="field-error" role="alert" hidden></p>\n</div>',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Author an Accessible Multi-Field Inquiry Form',
              instructions: 'Create semantic HTML for a service inquiry form featuring Name (`text`), Email (`email`), Budget Tier (`<fieldset>` + 3 radio options inside `<legend>`), and Project Brief (`<textarea>`), connecting every field with matching `for`/`id` labels and dedicated `aria-describedby` error elements.\n\nInspect the form with keyboard Tab and mouse clicks on labels to verify every control focuses accurately.',
              expectedOutcome: 'Zero placeholder-only inputs, clickable labels focus targets cleanly, radio group announces shared legend context, and mobile keyboards match field types.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why is relying solely on `placeholder` text without a visible `<label>` harmful for usability and accessibility?',
              options: ['Browsers disable form submission without placeholders', 'Placeholder hints vanish as soon as typing begins and fail to give reliable assistive labels', 'Placeholders break CSS Flexbox'],
              correctIndex: null,
              explanation: 'Persistent visible `<label for="...">` tags remain readable mid-edit, enlarge click hit targets, and guide screen readers accurately.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Which semantic HTML tags belong around a set of related radio buttons sharing one question?',
              options: ['`<div>` and `<span>`', '`<fieldset>` and `<legend>`', '`<ul>` and `<caption>`'],
              correctIndex: null,
              explanation: '`<fieldset>` and `<legend>` programmatically tie the shared question prompt to every radio option inside.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why is turning an invalid input border red by itself insufficient under WCAG accessibility standards?',
              options: ['Red borders increase image payload size', 'Color alone fails color-blind users and gives zero recovery guidance without clear adjacent text', 'Browsers override red borders automatically'],
              correctIndex: null,
              explanation: 'Accessible validation always pairs visual indicators with explicit textual error instructions.',
            },
          ],
          summary: 'Semantic input types, persistent `<label>` associations, and `<fieldset>` grouping make forms intuitive before JavaScript runs.',
          takeaways: [
            'Always pair `<label for="...">` with matching `id`—never substitute placeholder-only labels',
            'Match `type="email"`, `tel`, and `autocomplete` hints to real field data',
            'Use `<fieldset>` + `<legend>` for related radio/checkbox options',
          ],
          furtherReading: [
            { title: 'MDN: Your First Form', url: 'https://developer.mozilla.org/en-US/docs/Learn/Forms/Your_first_web_form' },
          ],
          completionCriteria: 'Author the accessible inquiry markup and answer all 3 assessment questions.',
        }),
        buildRedactedLesson({
          id: 'les-fe-7-2',
          position: 2,
          title: 'Client-Side Validation & Helpful Error Messaging',
          introduction: 'Thoughtful JavaScript validation replaces abrupt browser popups with calm, specific inline recovery guidance right where users are typing.',
          objectives: [
            'Intercept form submission via `e.preventDefault()` and validate normalized trimmed values',
            'Attach explicit `novalidate` on JS-enhanced forms so custom inline UI replaces generic bubbles cleanly',
            'Move keyboard focus to the first failing input and clear errors immediately as users correct typing',
            'Explain why client-side checks improve UX while server-side validation remains mandatory for security',
          ],
          estMinutes: 28,
          blocks: [
            { type: 'heading', level: 2, text: 'Taking Control of Validation UX Safely' },
            {
              type: 'paragraph',
              text: 'Default HTML5 validation bubbles (`required`, `type="email"`) provide useful baseline fallback if scripts fail to load, yet look inconsistent across browsers and vanish abruptly on scroll. Adding `novalidate` onto `<form novalidate>` via JavaScript (never hardcoded if JS isn’t guaranteed, or set programmatically inside your init script!) tells the browser: let our custom inline validation handler check every field simultaneously and display calm, helpful guidance beside every field that needs attention.',
            },
            {
              type: 'paragraph',
              text: 'Always `.trim()` user values before testing length or emptiness—otherwise `"   "` passes naive checks while storing blank strings. Validate each field into an `errors` dictionary (`{ email: "Enter a valid email address like name@company.com" }`), display all errors cleanly under matching inputs with `aria-invalid="true"`, and focus the **first** invalid control (`firstInvalidInput.focus()`) so keyboard users jump straight to the fix.',
            },
            {
              type: 'code',
              title: 'Clean Form Validation Flow With Immediate Recovery',
              language: 'javascript',
              code: 'form.setAttribute("novalidate", "");\n\nform.addEventListener("submit", (e) => {\n  e.preventDefault();\n  const email = form.email.value.trim();\n  const msg = form.message.value.trim();\n  const errors = {};\n\n  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {\n    errors.email = "Enter a valid email address (for example, alex@studio.com).";\n  }\n  if (msg.length < 20) {\n    errors.message = "Share a short project note (at least 20 characters).";\n  }\n\n  renderFieldErrors(errors);\n  if (Object.keys(errors).length === 0) {\n    showSuccessConfirmation();\n    form.reset();\n  }\n});',
            },
            { type: 'heading', level: 2, text: 'Live Recovery and the Server-Side Security Boundary' },
            {
              type: 'paragraph',
              text: 'Nothing frustrates users faster than an error message that stays glaring red even after they fixed their typo. Attach a lightweight `input` listener clearing that specific field’s error text (`aria-invalid="false"`) as soon as its condition passes or the user begins editing. Finally, never mistake client-side JavaScript validation for security enforcement: anyone can disable JS or send HTTP requests directly via `curl`. Client validation exists purely for helpful fast UX—any real backend route must re-validate, sanitize, and enforce limits independently.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Wire Inline Validation & Auto-Focus Recovery',
              instructions: 'Connect JavaScript validation to your inquiry form that checks: non-empty name (>= 2 trimmed chars), valid email pattern, selected budget tier, and message (>= 20 trimmed chars). Render errors beside each invalid input via `textContent`, set `aria-invalid="true"`, focus the first invalid field on submit, and clear errors live as the user edits.\n\nTest submitting blank spaces (`"   "`) and verify they are caught cleanly.',
              expectedOutcome: 'Submitting invalid inputs moves focus to the first bad field with clear inline text, editing clears the warning cleanly, and valid input shows a confirmation banner without page reload.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why should custom JS validation always call `.trim()` before checking `msg.length < 20`?',
              options: ['`.trim()` converts uppercase letters to lowercase', 'Whitespace-only entries like `"     "` would otherwise pass simple emptiness checks', '`.trim()` encrypts form values'],
              correctIndex: null,
              explanation: 'Trimming leading and trailing spaces catches blank whitespace submissions accurately.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What should happen to a field’s red inline error indicator once the user starts typing a valid correction?',
              options: ['Stay locked red until the page refreshes', 'Clear promptly on input so the form feels responsive rather than punitive', 'Trigger a `window.alert()` confirmation'],
              correctIndex: null,
              explanation: 'Immediate error clearing confirms to the user that their edit resolved the issue.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why must backend servers still validate every submitted payload even when frontend JS validation works cleanly?',
              options: ['Browsers lose CSS styles on POST requests', 'Client-side checks can be bypassed via DevTools or direct HTTP requests, so security requires server-side enforcement', 'Server validation replaces HTML `<label>` tags'],
              correctIndex: null,
              explanation: 'Client validation improves user feedback speed; server-side validation enforces real security and data integrity.',
            },
          ],
          summary: 'Trimmed validation checks, `aria-invalid` states, first-error focus, and live error clearing create trustworthy form experiences.',
          takeaways: [
            'Set `novalidate` via JS and render specific, helpful inline recovery messages',
            'Always `.trim()` inputs and focus the first invalid control on submit failure',
            'Pair client-side UX validation with mandatory server-side validation on live backends',
          ],
          furtherReading: [
            { title: 'MDN: Client-Side Form Validation', url: 'https://developer.mozilla.org/en-US/docs/Learn/Forms/Form_validation' },
          ],
          completionCriteria: 'Implement inline JS form validation and pass all 3 assessment questions.',
        }),
      ],
    },
    {
      id: 'ph-fe-8',
      position: 8,
      title: 'Website Integration and Deployment',
      summary: 'Connect pages cleanly, optimize images and metadata, run pre-launch QA audits, and deploy a live static site.',
      objectives: [
        'Configure accurate `<title>`, meta descriptions, Open Graph previews, and clean relative links',
        'Compress media assets and verify zero 404 or Console errors prior to launch',
        'Run structured keyboard, 375px mobile, and Lighthouse QA audits',
        'Deploy static builds cleanly to HTTPS CDN hosting and verify production paths',
      ],
      difficulty: 'Intermediate',
      estHours: 3.5,
      publicationStatus: 'published',
      activities: [
        buildActivity({
          id: 'act-fe-8',
          phaseId: 'ph-fe-8',
          position: 1,
          title: 'Run a Complete Pre-Launch Lighthouse & Keyboard Audit',
          description: 'Test your multi-section business website using keyboard Tab navigation, mobile emulation, and DevTools Lighthouse prior to deployment.',
          estMinutes: 30,
          instructions: 'Record your scores and list 2 concrete improvements made before final publish.',
          expectedOutput: 'Verified keyboard focus flow, compressed images, and clean deployment URL.',
        }),
      ],
      lessons: [
        buildRedactedLesson({
          id: 'les-fe-8-1',
          position: 1,
          title: 'Metadata, Asset Optimisation, and Pre-Launch QA',
          introduction: 'A great frontend project is verified across real screen sizes, throttled networks, and keyboard-only navigation before shipping to visitors.',
          objectives: [
            'Write distinct page `<title>` and `<meta name="description">` tags alongside Open Graph basics',
            'Optimize raster photos (WebP/JPEG compression, target sizing) to protect load performance',
            'Conduct systematic keyboard-only Tab navigation and WCAG contrast sweeps',
            'Eliminate broken relative links and stray Console warnings before release',
          ],
          estMinutes: 28,
          blocks: [
            { type: 'heading', level: 2, text: 'Document Metadata That Clarifies Every Share' },
            {
              type: 'paragraph',
              text: 'Before publishing a site, review `<head>` across every HTML page. Each route deserves a unique `<title>` (`Services — Harbour Bakery` vs. `Contact — Harbour Bakery`) and a concise 140–155 character `<meta name="description" content="...">` summarizing what visitors find on that page. Adding Open Graph metadata (`og:title`, `og:description`, `og:type`) plus a clean SVG or PNG favicon ensures shared links in Slack, email, or messaging apps render polished titles and descriptions instead of raw filenames.',
            },
            { type: 'heading', level: 2, text: 'Image Optimization and Pre-Launch Quality Audits' },
            {
              type: 'paragraph',
              text: 'The quickest way to tank mobile load speed is dropping an unresized 4000px camera PNG (`6.5 MB`) straight into a 600px card thumbnail. Resize exported images to at most 2x their largest rendered CSS width (for instance, `1200px` wide for a `600px` crisp retina card) and save photos as compressed **WebP** or **JPEG** (`< 150 KB`), reserving PNG strictly for sharp crisp graphics needing lossless transparency and **SVG** for logos and simple icons.',
            },
            {
              type: 'table',
              title: 'Pre-Launch Quality Assurance Matrix',
              headers: ['Audit Area', 'How to Test', 'Passing Standard'],
              rows: [
                ['Responsiveness', 'DevTools Device Mode at 360px, 768px, 1440px', 'Zero horizontal scrollbars; readable buttons and nav wrapping'],
                ['Keyboard & Focus', 'Unplug mouse; press Tab, Shift+Tab, Enter, Space', 'Every interactive control reachable with clear `:focus-visible` outline'],
                ['Network & Console', 'Reload with Disable Cache in Network & Console tabs', 'HTTP 200 across all CSS/JS/images; zero JS runtime errors'],
                ['Accessibility & Contrast', 'DevTools Lighthouse + color contrast readout', 'Body text >= 4.5:1; single `<h1>`; all `<img>` carry valid `alt`'],
              ],
            },
            { type: 'heading', level: 2, text: 'Avoiding Late-Stage Launch Surprises' },
            {
              type: 'paragraph',
              text: 'Unchecked broken `href` anchors (`#about` pointing to missing `#aboot` IDs), unstyled `mailto:` links, and forgotten console debug statements undermine credibility instantly. Running a calm 15-minute pre-launch sweep—tabbing end-to-end through the whole page, verifying all form error/success branches, and auditing Lighthouse scores—catches 95% of embarrassments before real customers arrive.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Execute a Complete 4-Point Pre-Launch QA Audit',
              instructions: 'Inspect a multi-section webpage using DevTools: (1) verify distinct `<title>` and `<meta name="description">`, (2) inspect Network image payload sizes confirming zero multi-megabyte raw photos, (3) navigate top-to-bottom strictly with keyboard Tab/Enter confirming visible focus states, and (4) capture Lighthouse Accessibility & Best Practices scores.\n\nWrite a brief QA log noting two issues found and fixed.',
              expectedOutcome: 'Documented zero 404 assets, complete keyboard reachability, compressed media under target sizes, and resolved accessibility warnings.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What is the ideal format choice when exporting a crisp vector brand logo vs. a full-bleed bakery photograph for the web?',
              options: ['BMP for both', 'SVG for the crisp vector logo and compressed WebP/JPEG for the photograph', 'Uncompressed 4000px PNG for both'],
              correctIndex: null,
              explanation: 'SVGs stay infinitely sharp at tiny file sizes for vector logos, while WebP/JPEG compresses photography far better than PNG.',
            },
            {
              type: 'knowledge_check',
              prompt: 'How do you quickly verify that a webpage supports keyboard-only navigation prior to launch?',
              options: ['Inspect CSS file size', 'Step through the entire page using Tab, Shift+Tab, Enter, and Space without touching the mouse', 'Disable JavaScript temporarily'],
              correctIndex: null,
              explanation: 'Keyboard walkthroughs immediately expose missing focus outlines, unreachable `<div onclick>` widgets, and broken tab order.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why should image assets be resized near 1x–2x their largest rendered display width before publishing?',
              options: ['Browsers refuse to load photos over 1000px', 'Prevents mobile visitors from wasting megabytes downloading oversized pixels the screen shrinks away', 'Resizing automatically adds `alt` attributes'],
              correctIndex: null,
              explanation: 'Right-sizing imagery dramatically speeds up Largest Contentful Paint on cellular networks.',
            },
          ],
          summary: 'Disciplined metadata, compressed media, and keyboard/Lighthouse QA sweeps turn functional code into reliable public websites.',
          takeaways: [
            'Give every HTML page an accurate `<title>`, `<meta name="description">`, and favicon',
            'Resize and compress photos cleanly (WebP/JPEG) and keep logos in SVG',
            'Run a full keyboard-only Tab pass and check Console for zero 404/JS errors',
          ],
          furtherReading: [
            { title: 'MDN: Publishing Your Website', url: 'https://developer.mozilla.org/en-US/docs/Learn/Getting_started_with_the_web/Publishing_your_website' },
          ],
          completionCriteria: 'Complete the 4-point QA audit log and pass all 3 assessment questions.',
        }),
        buildRedactedLesson({
          id: 'les-fe-8-2',
          position: 2,
          title: 'Deploying Static Sites & Managing Clean Releases',
          introduction: 'Modern static hosting platforms serve HTML, CSS, and JavaScript globally over HTTPS CDNs—and clean release habits verify that production matches local previews.',
          objectives: [
            'Prepare clean Git repositories with a clear `README.md` and root `index.html` entry point',
            'Prevent sub-path deployment 404 bugs by verifying relative `./` paths across CSS, JS, and media',
            'Publish a static site cleanly via GitHub Pages, Netlify, Cloudflare Pages, or Vercel',
            'Verify live HTTPS deployments in a fresh incognito browser session post-release',
          ],
          estMinutes: 28,
          blocks: [
            { type: 'heading', level: 2, text: 'Preparing a Clean Repository for Deployment' },
            {
              type: 'paragraph',
              text: 'Static hosting platforms—such as GitHub Pages, Cloudflare Pages, Netlify, and Vercel—serve compiled or plain HTML/CSS/JS bundles from global Content Delivery Networks (CDNs) automatically with free TLS/HTTPS certificates. Before connecting a repository to a host, verify your entry `index.html` resides cleanly at the expected root (or configured build output directory like `dist/`), remove dead experimental copies (`index-old-2.html`), and write a concise `README.md` documenting project structure, setup steps, and live demo link.',
            },
            {
              type: 'paragraph',
              text: 'The #1 post-deployment snag beginners hit is **broken assets on sub-path hosts**. When a site deploys to `https://alex.github.io/bakery-site/`, the project sits inside `/bakery-site/`, not domain root `/`. Any link written as `/styles/main.css` asks the browser for `https://alex.github.io/styles/main.css` and fails with HTTP 404—leaving an unstyled white text page online! Writing `./styles/main.css` (relative to the current directory) works identically across `localhost`, root custom domains, and sub-path repositories.',
            },
            {
              type: 'steps',
              title: 'Clean Static Deployment & Verification Workflow',
              items: [
                'Audit all HTML `<link>`, `<script>`, `<img>`, and navigation `href` paths to verify clean relative paths (`./styles/main.css`) and exact filename casing.',
                'Commit your clean release to Git (`git status`, `git add`, clear commit message) and push to your remote `main` branch.',
                'Enable static hosting (e.g., GitHub Pages from branch `main /root`, or Netlify/Cloudflare Pages build) and wait for green HTTPS provisioning.',
                'Open the live `https://...` URL inside a fresh Incognito/Private window (bypassing local cache) and check DevTools Network + Console for zero 404s.',
              ],
            },
            { type: 'heading', level: 2, text: 'Post-Deploy Verification & Iterative Releases' },
            {
              type: 'paragraph',
              text: 'Never call deployment done the second a build logs green. Open the public URL on an actual phone or fresh private browser window and click every navigation link, submit the inquiry form validation check, and test mobile responsiveness one final time. Keeping future edits organized on short-lived feature branches—previewing locally first before merging to `main`—ensures your live site stays dependable as it evolves.',
            },
            {
              type: 'demonstration',
              title: 'Practical Exercise: Prepare & Verify a Production-Ready Release Package',
              instructions: 'Audit a multi-file website folder for deployment readiness: confirm `index.html` sits at the root, convert any root-absolute `/styles/...` or `/images/...` references to portable relative paths (`./styles/...`), add a clear `README.md` explaining the architecture, and test serving the folder via a local HTTP server (not double-clicking `file://`) in a private browser window checking Network for zero 404s.',
              expectedOutcome: 'Zero `file://` path dependencies, zero root-absolute sub-path breakages, clean `README.md`, and verified zero-error HTTP response across all assets.',
            },
            {
              type: 'knowledge_check',
              prompt: 'What happens if an HTML file links `/styles/main.css` with a leading slash when deployed under `https://user.github.io/site-name/`?',
              options: ['It resolves relative to domain root (`https://user.github.io/styles/main.css`) and returns a 404 unstyled page', 'GitHub Pages rewrites leading slashes automatically', 'CSS loads twice as fast'],
              correctIndex: null,
              explanation: 'Portable relative paths (`./styles/main.css`) resolve reliably across both root domains and sub-path repository deployments.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why should you always inspect your freshly deployed live HTTPS URL inside an Incognito/Private browser tab?',
              options: ['Private mode disables CSS Grid', 'Confirms uncached real visitors receive all assets cleanly over HTTPS without relying on your local cache', 'Private windows ignore DNS'],
              correctIndex: null,
              explanation: 'Fresh uncached inspection immediately exposes stale cache illusions, missing files, or HTTPS path bugs.',
            },
            {
              type: 'knowledge_check',
              prompt: 'Why is opening HTML files directly via double-click (`file:///...`) unreliable compared to testing over a local HTTP server?',
              options: ['`file://` paths behave differently from HTTP relative roots and block standard ES modules (`type="module"`) due to CORS rules', 'CSS variables break over HTTPS', '`file://` ignores `alt` tags'],
              correctIndex: null,
              explanation: 'Testing over `http://localhost` mirrors real web server origin, relative routing, and ES module security rules accurately.',
            },
          ],
          summary: 'Portable relative paths, clean Git commits, and uncached post-deploy verification ensure local craftsmanship ships cleanly to production.',
          takeaways: [
            'Use relative asset paths (`./styles/main.css`) for seamless sub-path and root hosting',
            'Preview sites over a local HTTP server rather than `file://`',
            'Verify the live HTTPS link in a fresh private window immediately after deploy',
          ],
          furtherReading: [
            { title: 'GitHub Pages Quickstart', url: 'https://docs.github.com/en/pages/quickstart' },
          ],
          completionCriteria: 'Verify deployment-ready relative paths and pass all 3 assessment questions.',
        }),
      ],
    },
  ];
}

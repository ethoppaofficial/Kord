/**
 * Core library module: lessonBlocks.js. Exports: BLOCK_TYPE_CATALOG, createEmptyBlock.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
// SEC-11: the legacy renderLessonBlocks renderer was removed. It was
// unused by every page (only BLOCK_TYPE_CATALOG / createEmptyBlock are
// imported) and emitted knowledge-check answers into the DOM as
// data-correct / data-explanation attributes. Lesson rendering goes
// through lessonArticle.js / richTextLesson.js, which never embed
// answer keys in markup.

export const BLOCK_TYPE_CATALOG = [
  { type: 'heading', label: 'Subheading' },
  { type: 'paragraph', label: 'Explanation paragraph' },
  { type: 'steps', label: 'Numbered steps' },
  { type: 'bullets', label: 'Bullet list' },
  { type: 'definition', label: 'Key definition' },
  { type: 'example', label: 'Worked example' },
  { type: 'case_study', label: 'Case study' },
  { type: 'table', label: 'Comparison table' },
  { type: 'callout', label: 'Important note' },
  { type: 'demonstration', label: 'Practical demonstration' },
  { type: 'code', label: 'Code / template snippet' },
  { type: 'image', label: 'Illustration / diagram' },
  { type: 'video', label: 'Embedded YouTube video' },
  { type: 'resource_download', label: 'Downloadable / study reference' },
  { type: 'knowledge_check', label: 'Inline knowledge check' },
];

/**
 * @param {string} type
 * @returns {import('../types/kord.d.ts').LessonBlock}
 */
export function createEmptyBlock(type) {
  const id = `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  switch (type) {
    case 'heading':
      return { id, type: 'heading', text: 'Section heading' };
    case 'paragraph':
      return { id, type: 'paragraph', text: '' };
    case 'steps':
      return { id, type: 'steps', title: 'Step-by-step walkthrough', items: ['Step 1', 'Step 2'] };
    case 'bullets':
      return { id, type: 'bullets', title: 'Key points', items: ['Point 1', 'Point 2'] };
    case 'definition':
      return { id, type: 'definition', term: 'Term', meaning: 'Clear definition.' };
    case 'example':
      return { id, type: 'example', title: 'Real-world example', body: '' };
    case 'case_study':
      return { id, type: 'case_study', title: 'Case study', scenario: '', takeaway: '' };
    case 'table':
      return { id, type: 'table', title: 'Comparison', headers: ['Column A', 'Column B'], rows: [['Value 1', 'Value 2']] };
    case 'callout':
      return { id, type: 'callout', title: 'Important note', text: '' };
    case 'demonstration':
      return { id, type: 'demonstration', title: 'Practical demonstration', instructions: '', expectedOutcome: '' };
    case 'code':
      return { id, type: 'code', title: 'Template / Code', language: 'text', code: '' };
    case 'image':
      return { id, type: 'image', title: 'Concept illustration', url: '', alt: '', caption: '' };
    case 'video':
      return { id, type: 'video', provider: 'youtube', videoId: '', url: '', title: '', description: '', duration: '', transcript: '', viewingInstructions: '' };
    case 'resource_download':
      return { id, type: 'resource_download', title: 'Reference guide', description: '', url: '', formatLabel: 'Guide' };
    case 'knowledge_check':
      return { id, type: 'knowledge_check', prompt: 'Quick check question?', options: ['Option A', 'Option B'], correctIndex: 0, explanation: '' };
    default:
      return { id, type: 'paragraph', text: '' };
  }
}

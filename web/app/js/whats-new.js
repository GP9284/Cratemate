// The list of what's new in each release.
import { RELEASES } from './releases.js';
import { h, openDialog } from './ui.js';

// Built from its parts, as a date on its own is read as midnight in London, which is the day before further west.
const dayName = (date) => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
};

export function openWhatsNew() {
  const dialog = openDialog('sheet', 'What’s new', [
    h('div', { class: 'sheet-head' }, h('h2', {}, 'What’s new'), h('button', { class: 'text-button', onclick: () => dialog.close() }, 'Done')),
    h('div', { class: 'releases' }, RELEASES.flatMap(({ date, changes }) => [
      h('h3', {}, dayName(date)),
      h('ul', {}, changes.map((change) => h('li', {}, change))),
    ])),
  ]);
}

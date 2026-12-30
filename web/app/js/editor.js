// Adds a record, or edits one that's already in the library.
import { pictureField } from './picture-field.js';
import { MOST_DISCS, cleanDiscs } from './plays.js';
import { applyDraft, canSave, isYearValid, newRecord } from './records.js';
import { swipeBack } from './swipe.js';
import { h, openDialog } from './ui.js';
import { CURRENCIES, GRADES, chosenCurrency, discogsSearch, parseAmount } from './value.js';

const FIELDS = [
  { name: 'artist', label: 'Artist', autocapitalize: 'words' },
  { name: 'title', label: 'Title', autocapitalize: 'words' },
  { name: 'year', label: 'Year', inputmode: 'numeric', maxlength: 4 },
  { name: 'label', label: 'Label', autocapitalize: 'words' },
  { name: 'catalogueNumber', label: 'Catalogue number', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false' },
  { name: 'format', label: 'Format, such as LP or 7-inch' },
  { name: 'barcode', label: 'Barcode', inputmode: 'numeric' },
];
const VINYL = { name: 'vinyl', label: 'What the vinyl looks like, such as red with black splatter' };
const NOTES = { name: 'notes', label: 'Notes' };

/**
 * `save(record, pictures)` keeps it. Nothing reaches the library until then.
 * It can start with `details` that were looked up, a `getCover` that downloads its picture, and a `note`.
 * `showVinyl` starts at the part about the vinyl.
 */
export function openEditor(existing, save, { details = {}, getCover, note, showVinyl = false } = {}) {
  const original = { ...newRecord(), ...existing, ...details };
  let isSaving = false, dialog = null;

  const inputs = Object.fromEntries([...FIELDS, VINYL, NOTES].map(({ name, label, ...rest }) => {
    const input = h(name === 'notes' ? 'textarea' : 'input', { id: `field-${name}`, name, autocomplete: 'off', ...rest });
    input.value = original[name] ?? '';
    return [name, input];
  }));
  const grade = (name) => {
    const select = h('select', { id: `field-${name}` }, h('option', { value: '' }, 'Not graded'),
      Object.entries(GRADES).map(([code, words]) => h('option', { value: code }, `${words} (${code})`)));
    select.value = original[name] ?? '';
    return select;
  };
  inputs.discs = h('select', { id: 'field-discs' },
    Array.from({ length: MOST_DISCS }, (_, i) => h('option', { value: i + 1 }, i + 1)));
  inputs.discs.value = cleanDiscs(original.discs);
  inputs.vinylCondition = grade('vinylCondition');
  inputs.sleeveCondition = grade('sleeveCondition');
  inputs.value = h('input', { id: 'field-value', inputmode: 'decimal', autocomplete: 'off', 'aria-describedby': 'value-problem' });
  inputs.value.value = original.value === null || original.value === undefined ? ''
    : Number.isInteger(original.value) ? original.value : original.value.toFixed(2);
  const currency = original.valueCurrency ?? chosenCurrency();
  inputs.valueCurrency = h('select', { 'aria-label': 'Currency of the value' },
    [...new Set([...CURRENCIES, currency])].map((code) => h('option', { value: code }, code)));
  inputs.valueCurrency.value = currency;
  const draft = () => Object.fromEntries(Object.entries(inputs).map(([name, input]) => [name, input.value]));
  const started = JSON.stringify(draft());

  const problem = h('p', { class: 'problem', role: 'alert' });
  const yearProblem = h('p', { class: 'problem', id: 'year-problem' });
  inputs.year.setAttribute('aria-describedby', 'year-problem');
  const valueProblem = h('p', { class: 'problem', id: 'value-problem' });
  // Opens beside the app, so what's typed here stays.
  const discogs = h('a', { class: 'outline pill', target: '_blank', rel: 'noopener noreferrer' }, 'Look it up on Discogs');
  const saveButton = h('button', { class: 'text-button', type: 'submit', form: 'record-form' }, 'Save');
  const cover = pictureField('sleeve', original.coverID, () => refresh());
  const vinyl = pictureField('disc', original.vinylID, () => refresh());
  const pictures = [cover, vinyl];
  const canLeave = () => !(pictures.some((p) => p.hasChanges) || JSON.stringify(draft()) !== started) || confirm('Discard your changes?');

  function refresh() {
    if (!dialog) return;
    saveButton.disabled = isSaving || pictures.some((p) => p.isBusy) || !canSave(draft());
    yearProblem.textContent = isYearValid(inputs.year.value) ? '' : 'Enter the year as four digits, such as 1979.';
    valueProblem.textContent = Number.isNaN(parseAmount(inputs.value.value)) ? 'Enter the value as a number, such as 25 or 12.50.' : '';
    discogs.href = discogsSearch(draft());
    discogs.hidden = !['artist', 'title', 'barcode'].some((name) => inputs[name].value.trim());
  }

  async function submit(event) {
    event.preventDefault();
    refresh();
    if (saveButton.disabled) return;
    const record = applyDraft(original, draft());
    if (cover.picture !== undefined) Object.assign(record, { coverID: cover.picture?.id ?? null, coverColor: cover.picture?.color ?? null });
    if (vinyl.picture !== undefined) record.vinylID = vinyl.picture?.id ?? null;
    isSaving = true;
    problem.textContent = '';
    refresh();
    try {
      await save(record, pictures.map((p) => p.picture).filter(Boolean));
      dialog.close();
    } catch (error) {
      isSaving = false;
      refresh();
      problem.textContent = error?.name === 'QuotaExceededError'
        ? 'There isn’t enough space on this device to save the record.'
        : 'The record couldn’t be saved. Try again.';
      problem.scrollIntoView({ block: 'center' });
    }
  }

  const field = ({ name, label }) => h('div', { class: 'field' }, h('label', { for: `field-${name}` }, label), inputs[name],
    name === 'year' && yearProblem);
  const vinylHeading = h('h3', {}, 'The vinyl');
  dialog = openDialog('screen editor', existing ? 'Edit record' : 'Add record', [
    h('header', { class: 'bar' },
      h('button', { class: 'text-button', type: 'button', onclick: () => { if (canLeave()) dialog.close(); } }, 'Cancel'),
      h('h2', {}, existing ? 'Edit record' : 'Add record'), saveButton),
    h('form', { id: 'record-form', class: 'scroller', novalidate: true, onsubmit: submit, oninput: refresh },
      note && h('p', { class: 'status' }, note), problem, cover.element,
      FIELDS.flatMap((each) => [field(each), each.name === 'format' && field({ name: 'discs', label: 'Number of discs' })]),
      vinylHeading, vinyl.element, field(VINYL),
      h('h3', {}, 'Condition and value'),
      field({ name: 'vinylCondition', label: 'Vinyl condition' }), field({ name: 'sleeveCondition', label: 'Sleeve condition' }),
      h('div', { class: 'field' }, h('label', { for: 'field-value' }, 'Median value'),
        h('div', { class: 'money' }, inputs.value, inputs.valueCurrency), valueProblem,
        h('p', { class: 'note' }, 'The median is under Statistics on the record’s Discogs page.')),
      h('div', { class: 'row' }, discogs),
      field(NOTES),
      h('p', {}, 'Only the artist and title are needed. You can add the rest later.')),
  ], { canClose: canLeave, onClose: () => pictures.forEach((p) => p.stop()) });
  swipeBack(dialog, () => {
    if (!canLeave()) return false;
    dialog.close();
  });
  refresh();
  if (getCover) cover.download(getCover);
  if (showVinyl) vinylHeading.scrollIntoView();
}

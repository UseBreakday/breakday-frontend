import './verification.css';
import { RULES } from './rules';
import type { Rule } from './types';
import { applyPractice, available, DAY, freshPractice, opening, UNIT, type Action } from './verification-model';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const select = el<HTMLSelectElement>('rule');
const progress = el<HTMLProgressElement>('progress');
const activity = el('activity');
let model = freshPractice();
const format = (v: bigint) => {
  const fraction = (v % UNIT).toString().padStart(7, '0').replace(/0+$/, '');
  return (v / UNIT).toString() + (fraction ? '.' + fraction : '');
};
function render() {
  el('rule-description').textContent = RULES[model.rule].long(model.percent);
  el('balance').textContent = format(model.saved);
  el('available').textContent = format(available(model));
  el('clock-text').textContent = 'Practice day ' + model.now / DAY + ' · Goal day 7';
  el('opening-text').textContent = model.rule === 'flexible' ? 'Flexible access' : 'Opens day ' + opening(model) / DAY;
  progress.value = Math.min(model.now / DAY, 7);
  el('vault-state').textContent = !model.created ? 'Not created' : model.closed ? 'Closed' : model.rule === 'flexible' ? 'Flexible access'
    : model.now >= opening(model) ? 'Ready to withdraw' : model.requested !== null ? 'Early request pending' : 'Locked';
  select.disabled = model.created;
}
function reset() {
  model = freshPractice(select.value as Rule);
  activity.replaceChildren(Object.assign(document.createElement('li'), { textContent: 'No actions yet.' }));
  el('result').textContent = 'Create a practice vault to begin.';
  el('result').className = 'result';
  render();
}
el('reset').addEventListener('click', reset);
select.addEventListener('change', reset);
document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(button => button.addEventListener('click', () => {
  const { state, message, outcome } = applyPractice(model, button.dataset.action as Action);
  model = state;
  el('result').textContent = message;
  el('result').className = 'result ' + outcome;
  if (activity.firstElementChild?.textContent === 'No actions yet.') activity.replaceChildren();
  const row = document.createElement('li');
  row.className = outcome;
  row.textContent = 'Day ' + model.now / DAY + ' · ' + message;
  activity.prepend(row);
  if (activity.children.length > 16) activity.lastElementChild?.remove();
  render();
}));
render();

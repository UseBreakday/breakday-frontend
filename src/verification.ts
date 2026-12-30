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
  if (['ask','cancel','withdraw'].includes(button.dataset.action ?? '')) el('feedback').hidden = false;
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

const liveButton = el<HTMLButtonElement>('live-run');
const liveStatus = el('live-status');
const log = el('live-log');
liveButton.addEventListener('click', async () => {
  if (liveButton.disabled) return;
  liveButton.disabled = true;
  log.replaceChildren();
  liveStatus.textContent = 'Connecting to Stellar Testnet…';
  try {
    const {runTestnet} = await import('./live-run');
    await runTestnet((label, hash) => {
      const row = document.createElement('li');
      row.textContent = label;
      if (hash) {
        const link = document.createElement('a');
        link.href = 'https://stellar.expert/explorer/testnet/tx/' + hash;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Receipt ↗';
        link.setAttribute('aria-label', 'Receipt for ' + label);
        row.append(' ', link);
      }
      log.append(row);
    }, message => { liveStatus.textContent = message; });
    liveStatus.textContent = 'Complete · Two vaults and four blocked attempts checked.';
    liveButton.textContent = 'Run complete';
  } catch {
    liveStatus.textContent = 'Run incomplete. Last step: ' + liveStatus.textContent + ' Check the recorded receipts below or try again later with a new test account.';
    liveButton.disabled = false;
    liveButton.textContent = 'Retry with a new test account';
  }
});

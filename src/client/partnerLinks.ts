/**
 * Writes the Travelpayouts tracking link only when a person uses it.
 *
 * The page ships each partner's own address as the href, so a crawler that
 * reads or follows links never reaches Travelpayouts and is not counted as a
 * click. On a real press or click the href becomes the tracking link, before
 * the browser follows it. Without JavaScript the link goes straight to the
 * partner, untracked.
 */
import { buildTpLink, TP_PROGRAMS, type TpProgramKey } from '../lib/travelpayouts';

function arm(event: Event) {
  // Script-made events don't count: element.click() from a bot stays untracked.
  if (!event.isTrusted) return;
  const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[data-tp]');
  const program = link?.dataset.tp as TpProgramKey | undefined;
  if (!link || !program || !(program in TP_PROGRAMS)) return;
  link.href = buildTpLink(link.dataset.tpUrl!, program, link.dataset.placement);
}

// pointerdown and contextmenu come before "open in new tab" and "copy link";
// click is also what Enter on a focused link fires; auxclick is the middle button.
for (const type of ['pointerdown', 'contextmenu', 'click', 'auxclick']) {
  document.addEventListener(type, arm, { capture: true });
}

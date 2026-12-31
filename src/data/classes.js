// CIN positions 13-15.
// Sources: General Circular 12/2000, Annexure III, and the FIU-IND FINGate 2.0
// reports manual v1.4, pp. 70-71. OPC is in neither; it is seen in real CINs.
// `note` is set where those sources disagree or are silent.

const entry = (label, note = null) => Object.freeze({ label, note });

export const COMPANY_CLASSES = new Map([
  ['PTC', entry('Private limited company')],
  ['PLC', entry('Public limited company')],
  ['OPC', entry('One Person Company')],
  ['NPL', entry('Non-profit company (Section 8, formerly Section 25)')],
  ['GOI', entry('Central government company')],
  ['SGC', entry('State government company')],
  ['FTC', entry('Private limited subsidiary of a foreign company')],
  ['FLC', entry(
    'Public limited foreign company, or financial lease company',
    'Official sources disagree: the 2000 circular says public limited foreign company incorporated in India; the FIU-IND manual says financial lease company (public limited).',
  )],
  ['GAP', entry(
    'Guarantee or general association company (public)',
    'The 2000 circular says "Guarantee & Association"; the FIU-IND manual says "General Association".',
  )],
  ['GAT', entry(
    'Guarantee or general association company (private)',
    'The 2000 circular says "Guarantee & Association"; the FIU-IND manual says "General Association".',
  )],
  ['ULL', entry('Public company with unlimited liability')],
  ['ULT', entry('Private company with unlimited liability')],
]);

// Common mix-ups. These are still errors; the hint is only added to the message.
export const CLASS_HINTS = new Map([
  ['SCG', 'State government companies use SGC'],
]);

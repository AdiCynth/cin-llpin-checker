// CIN positions 7-8.
// source "circular": General Circular 12/2000 (25 Oct 2000), Annexure II.
// source "observed": not in that circular; seen in published CINs and company
// directories. No official MCA list was found for these.
// Every code is accepted for any year, because MCA has recoded older companies.

const circular = (name) => Object.freeze({ name, office: null, source: 'circular' });
const observed = (name, office = null) => Object.freeze({ name, office, source: 'observed' });

export const STATES = new Map([
  ['AN', circular('Andaman & Nicobar Islands')],
  ['AP', circular('Andhra Pradesh')],
  ['AR', circular('Arunachal Pradesh')],
  ['AS', circular('Assam')],
  ['BR', circular('Bihar')],
  ['CH', circular('Chandigarh')],
  ['CT', circular('Chhattisgarh')],
  ['DD', circular('Daman & Diu')],
  ['DL', circular('Delhi')],
  ['DN', circular('Dadra & Nagar Haveli')],
  ['GA', circular('Goa')],
  ['GJ', circular('Gujarat')],
  ['HP', circular('Himachal Pradesh')],
  ['HR', circular('Haryana')],
  ['JH', circular('Jharkhand')],
  ['JK', circular('Jammu & Kashmir')],
  ['KA', circular('Karnataka')],
  ['KL', circular('Kerala')],
  ['LD', circular('Lakshadweep')],
  ['MH', circular('Maharashtra')],
  ['ML', circular('Meghalaya')],
  ['MN', circular('Manipur')],
  ['MP', circular('Madhya Pradesh')],
  ['MZ', circular('Mizoram')],
  ['NL', circular('Nagaland')],
  ['OR', circular('Odisha')],
  ['PB', circular('Punjab')],
  ['PY', circular('Puducherry')],
  ['RJ', circular('Rajasthan')],
  ['SK', circular('Sikkim')],
  ['TN', circular('Tamil Nadu')],
  ['TR', circular('Tripura')],
  ['UP', circular('Uttar Pradesh')],
  ['UR', circular('Uttarakhand')],
  ['WB', circular('West Bengal')],

  ['TG', observed('Telangana')],
  ['TS', observed('Telangana')],
  ['OD', observed('Odisha')],
  ['UT', observed('Uttarakhand')],
  ['LH', observed('Ladakh')],
  ['PN', observed('Maharashtra', 'Pune')],
  ['TZ', observed('Tamil Nadu', 'Coimbatore')],
  // Registrar offices operating from 16 Feb 2026.
  ['DC', observed('Delhi', 'Delhi-II')],
  ['MR', observed('Maharashtra', 'Mumbai-II')],
  ['ME', observed('Maharashtra', 'Nagpur')],
  ['UW', observed('Uttar Pradesh', 'Uttar Pradesh-II (Noida)')],
  ['WR', observed('West Bengal', 'Kolkata-II')],
]);

// Common mix-ups. These are still errors; the hint is only added to the message.
export const STATE_HINTS = new Map([
  ['CG', 'Chhattisgarh uses CT'],
  ['UK', 'Uttarakhand uses UR or UT'],
  ['LA', 'Ladakh uses LH'],
]);

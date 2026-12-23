import { validateTitleInput } from './titles.mjs';

const fields = ['property', 'county', 'transactionType', 'buyer', 'seller', 'lender', 'loanAmount', 'salesPrice', 'closingDate'];

export const CSV_HEADER = fields.join(',');
export const CSV_TEMPLATE = `${CSV_HEADER}\n`;

const parseCsv = (csv) => {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;

  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];
    if (quoted) {
      if (character === '"' && csv[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
    } else if (character === '"' && value === '') {
      quoted = true;
    } else if (character === ',') {
      row.push(value);
      value = '';
    } else if (character === '\r' || character === '\n') {
      if (character === '\r' && csv[index + 1] === '\n') index += 1;
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else {
      value += character;
    }
  }

  if (quoted) return { error: `Row ${rows.length + 1}: Close the quoted value.` };
  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }
  return { rows };
};

export const importTitleOrders = (store, csv) => {
  const parsed = parseCsv(typeof csv === 'string' ? csv : '');
  if (parsed.error) return { error: parsed.error };
  const [header, ...rows] = parsed.rows;
  if (!header || header.join(',') !== CSV_HEADER) return { error: `Row 1: Use the header ${CSV_HEADER}.` };
  if (rows.length === 0) return { error: 'Row 2: Add at least one order.' };

  const validated = [];
  for (const [index, values] of rows.entries()) {
    const rowNumber = index + 2;
    if (values.length !== fields.length) return { error: `Row ${rowNumber}: Expected ${fields.length} values; got ${values.length}.` };
    const input = Object.fromEntries(fields.map((field, fieldIndex) => [field, values[fieldIndex]]));
    const result = validateTitleInput(input);
    if (result.error) return { error: `Row ${rowNumber}: ${result.error}` };
    validated.push(input);
  }

  return { titles: validated.map((input) => store.create(input).title) };
};

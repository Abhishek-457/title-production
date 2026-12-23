import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const defaultModelFile = fileURLToPath(new URL('../data/model.json', import.meta.url));

export const extractionFieldLabels = {
  property: 'Property address',
  county: 'County',
  parcelId: 'Parcel ID',
  legalDescription: 'Legal description',
  buyer: 'Buyer',
  seller: 'Seller',
  lender: 'Lender',
  loanAmount: 'Loan amount',
  salesPrice: 'Sales price',
  closingDate: 'Closing date',
};

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const textValue = (value) => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '');
const countyValue = (value) => textValue(value).replace(/\s+county$/i, '').trim();
const modelFailure = 'AI extraction failed. Try again, or ask an administrator to check the model connection.';

const amountValue = (value, label) => {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return { value: null };
  if (typeof value !== 'number' && typeof value !== 'string') return { error: `${label} must be a number of 0 or more.` };
  const cleaned = typeof value === 'string' ? value.trim().replace(/[$,\s]/g, '') : value;
  const amount = typeof cleaned === 'number' ? cleaned : Number(cleaned);
  if (!Number.isFinite(amount) || amount < 0) return { error: `${label} must be a number of 0 or more.` };
  return { value: amount };
};

const dateValue = (value) => {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return { value: null };
  if (typeof value !== 'string') return { error: 'Closing date must be a date like 2026-12-31.' };
  const date = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Closing date must be a date like 2026-12-31.' };
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return { error: 'Closing date must be a date like 2026-12-31.' };
  return { value: date };
};

const confidenceValue = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  const normalized = number > 1 && number <= 100 ? number / 100 : number;
  return Math.min(1, Math.max(0, normalized));
};

const pageValue = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
};

const validateField = (name, value) => {
  if (name === 'property') {
    const property = textValue(value);
    return property ? { value: property } : { error: 'Property address must be text.' };
  }
  if (name === 'county') {
    const county = countyValue(value);
    return county ? { value: county } : { error: 'County must be text.' };
  }
  if (name === 'loanAmount') return amountValue(value, 'Loan amount');
  if (name === 'salesPrice') return amountValue(value, 'Sales price');
  if (name === 'closingDate') return dateValue(value);
  const valueText = textValue(value);
  return valueText ? { value: valueText } : { error: `${extractionFieldLabels[name] ?? name} must be text.` };
};

const normalizeFields = (rawFields) => {
  if (!Array.isArray(rawFields)) return { error: modelFailure };
  const seen = new Set();
  const fields = [];
  for (const item of rawFields) {
    if (!item || typeof item !== 'object') continue;
    const field = text(item.field);
    if (!extractionFieldLabels[field] || seen.has(field)) continue;
    const citation = item.citation && typeof item.citation === 'object' ? item.citation : {};
    const snippet = text(item.snippet) || text(citation.snippet);
    if (!snippet) continue;
    let value;
    if (field === 'county') value = countyValue(item.value);
    else if (field === 'loanAmount' || field === 'salesPrice') {
      const amount = amountValue(item.value, extractionFieldLabels[field]);
      if (amount.error || amount.value === null) continue;
      value = amount.value;
    } else if (field === 'closingDate') {
      const date = dateValue(item.value);
      if (date.error || date.value === null) continue;
      value = date.value;
    } else value = textValue(item.value);
    if (value === '') continue;
    fields.push({
      field,
      value,
      citation: { snippet, page: pageValue(item.page ?? citation.page) },
      confidence: confidenceValue(item.confidence ?? citation.confidence),
    });
    seen.add(field);
  }
  return { value: fields };
};

const parseJsonContent = (content) => {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
};

const extractionPrompt = [
  'You extract title order fields from a real estate document.',
  'Return only a JSON object shaped like {"fields":[{"field":"property","value":"456 Oak Ave","snippet":"exact words from the document","page":1,"confidence":0.95}]}.',
  'Use only these field names: property, county, parcelId, legalDescription, buyer, seller, lender, loanAmount, salesPrice, closingDate.',
  'Only include fields the document states. Each field needs an exact snippet from the document and a confidence from 0 to 1.',
  'Use YYYY-MM-DD for dates and plain numbers for amounts.',
].join(' ');

export const requestExtraction = async (config, document, fetchImpl = fetch) => {
  const url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        messages: [
          { role: 'system', content: extractionPrompt },
          { role: 'user', content: `Document: ${document.name}\n\n${document.text}` },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return { error: modelFailure };
  }
  if (!response.ok) {
    return { error: modelFailure };
  }
  let body;
  try {
    body = await response.json();
  } catch {
    return { error: modelFailure };
  }
  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return { error: modelFailure };
  const parsed = parseJsonContent(content);
  if (!parsed || typeof parsed !== 'object') return { error: modelFailure };
  const normalized = normalizeFields(parsed.fields);
  if (normalized.error) return normalized;
  return { fields: normalized.value };
};

export const resolveModelConfig = (env = process.env, saved = {}) => {
  const savedConfig = saved && typeof saved === 'object' ? saved : {};
  const envBaseUrl = (text(env.TITLE_AI_BASE_URL) || (text(env.FIREWORKS_API_KEY) ? 'https://api.fireworks.ai/inference/v1' : '')).replace(/\/+$/, '');
  const savedBaseUrl = text(savedConfig.baseUrl).replace(/\/+$/, '');
  const baseUrl = savedBaseUrl || envBaseUrl;
  const model = text(savedConfig.model) || text(env.TITLE_AI_MODEL);
  const envKey = text(env.TITLE_AI_API_KEY) || text(env.FIREWORKS_API_KEY);
  const apiKey = !savedBaseUrl || savedBaseUrl === envBaseUrl ? envKey : '';
  if (!baseUrl || !model) return { error: 'AI extraction is not set up yet. Ask an administrator to connect a model.' };
  return { baseUrl, model, apiKey };
};

export const openModelConfig = (filePath = defaultModelFile) => {
  const read = () => {
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };
  const set = (input) => {
    const source = input && typeof input === 'object' ? input : {};
    const baseUrl = text(source.baseUrl).replace(/\/+$/, '');
    let validUrl = false;
    try {
      const url = new URL(baseUrl);
      validUrl = url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      validUrl = false;
    }
    if (!baseUrl || !validUrl) return { error: 'Add a model URL like https://api.fireworks.ai/inference/v1.' };
    const model = text(source.model);
    if (!model) return { error: 'Add a model name.' };
    const config = { baseUrl, model };
    mkdirSync(dirname(filePath), { recursive: true });
    const temporary = `${filePath}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
    renameSync(temporary, filePath);
    return { config };
  };
  return { get: read, set };
};

export const extractDocument = async ({ store, modelConfigStore, env = process.env, titleId, documentIndex, fetchImpl = fetch }) => {
  const title = store.get(titleId);
  if (!title) return { status: 404, error: 'No title order with that id.' };
  const document = title.documents?.[documentIndex];
  if (!document) return { status: 404, error: 'No document with that index.' };
  const body = text(document.text);
  if (!body) return { status: 400, error: 'Add document text before extracting.' };
  const config = resolveModelConfig(env, modelConfigStore?.get?.() ?? {});
  if (config.error) return { status: 400, error: config.error };
  const result = await requestExtraction(config, { name: document.name, text: body }, fetchImpl);
  if (result.error) return { status: 502, error: result.error };
  const extractedAt = new Date().toISOString();
  const documentId = document.id ?? `D-${documentIndex + 1}`;
  const extraction = {
    documentId,
    documentName: document.name,
    model: config.model,
    extractedAt,
    fields: result.fields.map((field) => ({ ...field, decision: 'pending' })),
  };
  const count = extraction.fields.length;
  const activity = {
    action: 'extraction',
    at: extractedAt,
    documentId,
    documentName: document.name,
    model: config.model,
    note: `Extracted ${count} field${count === 1 ? '' : 's'} from ${document.name} with ${config.model}.`,
  };
  const saved = store.recordExtraction(titleId, documentIndex, extraction, activity);
  return { status: 200, extraction: saved.extraction, title: saved.title };
};

export const acceptExtraction = ({ store, titleId, documentIndex, fields }) => {
  const title = store.get(titleId);
  if (!title) return { status: 404, error: 'No title order with that id.' };
  const document = title.documents?.[documentIndex];
  if (!document) return { status: 404, error: 'No document with that index.' };
  const extraction = document.extraction;
  if (!extraction) return { status: 400, error: 'Extract fields before accepting them.' };
  if (!Array.isArray(fields) || !fields.length) return { status: 400, error: 'Choose at least one field to accept.' };
  const names = [...new Set(fields.map((field) => text(field)).filter(Boolean))];
  if (!names.length) return { status: 400, error: 'Choose at least one field to accept.' };
  const patch = {};
  for (const name of names) {
    const entry = extraction.fields.find((field) => field.field === name);
    if (!entry) return { status: 400, error: 'That field is not in this extraction.' };
    const validated = validateField(name, entry.value);
    if (validated.error) return { status: 400, error: validated.error };
    patch[name] = validated.value;
  }
  const labels = names.map((name) => extractionFieldLabels[name] ?? name);
  const activity = {
    action: 'acceptance',
    at: new Date().toISOString(),
    documentId: extraction.documentId,
    documentName: extraction.documentName,
    model: extraction.model,
    fields: names,
    note: `Accepted ${labels.join(', ')} from ${extraction.documentName} with ${extraction.model}.`,
  };
  const saved = store.acceptExtraction(titleId, documentIndex, names, patch, activity);
  return { status: 200, title: saved.title, extraction: saved.extraction };
};

export const rejectExtraction = ({ store, titleId, documentIndex, fields }) => {
  const title = store.get(titleId);
  if (!title) return { status: 404, error: 'No title order with that id.' };
  const document = title.documents?.[documentIndex];
  if (!document) return { status: 404, error: 'No document with that index.' };
  const extraction = document.extraction;
  if (!extraction) return { status: 400, error: 'Extract fields before rejecting them.' };
  if (!Array.isArray(fields) || !fields.length) return { status: 400, error: 'Choose at least one field to reject.' };
  const names = [...new Set(fields.map((field) => text(field)).filter(Boolean))];
  if (!names.length) return { status: 400, error: 'Choose at least one field to reject.' };
  for (const name of names) {
    if (!extraction.fields.some((field) => field.field === name)) return { status: 400, error: 'That field is not in this extraction.' };
  }
  const labels = names.map((name) => extractionFieldLabels[name] ?? name);
  const activity = {
    action: 'rejection',
    at: new Date().toISOString(),
    documentId: extraction.documentId,
    documentName: extraction.documentName,
    model: extraction.model,
    fields: names,
    note: `Rejected ${labels.join(', ')} from ${extraction.documentName} with ${extraction.model}.`,
  };
  const saved = store.rejectExtraction(titleId, documentIndex, names, activity);
  return { status: 200, title: saved.title, extraction: saved.extraction };
};

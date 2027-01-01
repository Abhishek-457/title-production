import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const defaultCountySourcesFile = fileURLToPath(new URL('../data/county-sources.json', import.meta.url));

const requiredText = (value, label) => {
  if (typeof value !== 'string' || value.trim() === '') return { error: `Add ${label}.` };
  return { value: value.trim() };
};

const optionalText = (value, label) => {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) return { value: null };
  if (typeof value !== 'string') return { error: `${label} must be text.` };
  return { value: value.trim() };
};

const validUrl = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return { error: 'Add an http or https URL.' };
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('bad protocol');
    return { value: url.href };
  } catch {
    return { error: 'Use an http or https URL.' };
  }
};

export const validateCountySource = (input) => {
  const source = input && typeof input === 'object' ? input : {};
  const county = requiredText(source.county, 'a county');
  if (county.error) return county;
  const name = requiredText(source.name, 'a source name');
  if (name.error) return name;
  const url = validUrl(source.url);
  if (url.error) return url;
  const coverageNote = optionalText(source.coverageNote, 'Coverage note');
  if (coverageNote.error) return coverageNote;
  const retrievalGuidance = optionalText(source.retrievalGuidance, 'Retrieval guidance');
  if (retrievalGuidance.error) return retrievalGuidance;

  return {
    county: county.value,
    name: name.value,
    url: url.value,
    coverageNote: coverageNote.value,
    retrievalGuidance: retrievalGuidance.value,
  };
};

const readSources = (filePath) => {
  let raw;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  if (!raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('not an array');
    return parsed;
  } catch {
    throw new Error(`${basename(filePath)} is not valid JSON. Restore or remove it before starting.`);
  }
};

export const openCountySourceStore = (filePath = defaultCountySourcesFile) => {
  const sources = readSources(filePath);

  const persist = () => {
    mkdirSync(dirname(filePath), { recursive: true });
    const temporary = `${filePath}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(sources, null, 2)}\n`, 'utf8');
    renameSync(temporary, filePath);
  };

  return {
    list: (county) => {
      const query = county?.trim().toLowerCase();
      return sources.filter((source) => !query || source?.county?.toLowerCase() === query).slice();
    },
    save: (input) => {
      const validated = validateCountySource(input);
      if (validated.error) return { error: validated.error };
      const source = validated;
      const index = sources.findIndex((entry) => entry?.county?.toLowerCase() === source.county.toLowerCase()
        && entry?.name?.toLowerCase() === source.name.toLowerCase());
      if (index === -1) sources.push(source);
      else sources[index] = source;
      persist();
      return { source };
    },
  };
};

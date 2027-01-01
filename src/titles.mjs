import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const defaultTitlesFile = fileURLToPath(new URL('../data/titles.json', import.meta.url));
export const maxDocumentFileSize = 10 * 1024 * 1024;
export const defaultDocumentChecklist = ['Order package', 'Search package', 'Commitment', 'Closing'];

const documentFileTypes = new Map([
  ['.pdf', 'application/pdf'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
]);

const textOrNull = (value) => (typeof value === 'string' ? value.trim() || null : null);
export const titleStatuses = ['open', 'search', 'exam', 'curative', 'clear', 'complete'];

const normalize = (value) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');

export const buildDocumentChecklist = (title) => defaultDocumentChecklist.map((name) => {
  const match = (title?.documents ?? []).find((document) => (
    typeof document?.name === 'string' && normalize(document.name) === normalize(name)
  ));
  return { name, status: match?.status === 'received' ? 'received' : 'missing' };
});

const checklistIndex = (documents, name) => documents.findIndex((document) => (
  typeof document?.name === 'string' && normalize(document.name) === normalize(name)
));

export const listDocumentItems = (title) => {
  const documents = title?.documents ?? [];
  const required = defaultDocumentChecklist.map((name) => {
    const index = checklistIndex(documents, name);
    const document = index >= 0 ? documents[index] : null;
    return {
      name,
      status: document?.status === 'received' ? 'received' : 'missing',
      receivedAt: document?.receivedAt ?? null,
      file: document?.file ?? null,
      index: index >= 0 ? index : null,
      required: true,
    };
  });
  const extras = documents
    .map((document, index) => ({ document, index }))
    .filter(({ document }) => !defaultDocumentChecklist.some((name) => (
      typeof document?.name === 'string' && normalize(document.name) === normalize(name)
    )))
    .map(({ document, index }) => ({
      name: document.name,
      status: document.status === 'received' ? 'received' : 'missing',
      receivedAt: document.receivedAt ?? null,
      file: document.file ?? null,
      index,
      required: false,
    }));
  return [...required, ...extras];
};

export const missingDocumentCount = (title) => listDocumentItems(title).filter((item) => item.status === 'missing').length;

const amountField = (value, label) => {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) return { value: null };
  if (typeof value !== 'number' && typeof value !== 'string') return { error: `${label} must be a number of 0 or more.` };
  const amount = typeof value === 'number' ? value : Number(value.trim());
  if (!Number.isFinite(amount) || amount < 0) return { error: `${label} must be a number of 0 or more.` };
  return { value: amount };
};

const dateField = (value) => {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) return { value: null };
  if (typeof value !== 'string') return { error: 'Closing date must be a date like 2026-12-31.' };
  const date = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Closing date must be a date like 2026-12-31.' };
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return { error: 'Closing date must be a date like 2026-12-31.' };
  return { value: date };
};

export const validateTitleFilters = (input) => {
  const source = input && typeof input === 'object' ? input : {};
  const value = (key) => (typeof source[key] === 'string' ? source[key].trim() : '');
  const status = value('status');
  if (status && !titleStatuses.includes(status)) {
    const labels = titleStatuses.map((value) => `${value.charAt(0).toUpperCase()}${value.slice(1)}`);
    return { error: `Choose a valid status: ${labels.join(', ')}.` };
  }
  const closingBefore = value('closingBefore');
  if (closingBefore && dateField(closingBefore).error) {
    return { error: 'Closing before must be a date like 2026-12-31.' };
  }
  return { filters: { status, county: value('county'), closingBefore, q: value('q') } };
};

export const filterTitles = (titles, { status = '', county = '', closingBefore = '', q = '' } = {}) => {
  const normalizedCounty = county.toLowerCase();
  const normalizedQuery = q.toLowerCase();
  return titles.filter((title) => (
    (!status || title.status === status)
    && (!normalizedCounty || String(title.county ?? '').trim().toLowerCase() === normalizedCounty)
    && (!closingBefore || (typeof title.closingDate === 'string' && title.closingDate <= closingBefore))
    && (!normalizedQuery || [title.fileNumber, title.property].some((value) => (
      typeof value === 'string' && value.toLowerCase().includes(normalizedQuery)
    )))
  ));
};

const loanNumberField = (value) => {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return { value: null };
  if (typeof value !== 'string') return { error: 'Loan number must be text.' };
  return { value: value.trim() };
};

export const validateTitleInput = (input) => {
  const source = input && typeof input === 'object' ? input : {};
  const property = typeof source.property === 'string' ? source.property.trim() : '';
  const county = typeof source.county === 'string' ? source.county.trim() : '';
  if (!property || !county) return { error: 'Add a property and county.' };

  let transactionType = null;
  if (source.transactionType !== undefined && source.transactionType !== null && source.transactionType !== '') {
    if (typeof source.transactionType !== 'string') return { error: 'Transaction type must be purchase or refinance.' };
    const type = source.transactionType.trim().toLowerCase();
    if (type) {
      if (type !== 'purchase' && type !== 'refinance') return { error: 'Transaction type must be purchase or refinance.' };
      transactionType = type;
    }
  }

  const loanAmount = amountField(source.loanAmount, 'Loan amount');
  if (loanAmount.error) return loanAmount;
  const salesPrice = amountField(source.salesPrice, 'Sales price');
  if (salesPrice.error) return salesPrice;
  const closingDate = dateField(source.closingDate);
  if (closingDate.error) return closingDate;
  const loanNumber = loanNumberField(source.loanNumber);
  if (loanNumber.error) return loanNumber;

  return {
    property,
    county,
    parcelId: textOrNull(source.parcelId),
    legalDescription: textOrNull(source.legalDescription),
    transactionType,
    buyer: textOrNull(source.buyer),
    seller: textOrNull(source.seller),
    lender: textOrNull(source.lender),
    loanNumber: loanNumber.value,
    loanAmount: loanAmount.value,
    salesPrice: salesPrice.value,
    closingDate: closingDate.value,
  };
};

const readTitles = (filePath) => {
  let raw;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  if (!raw.trim()) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`${basename(filePath)} is not valid JSON. Restore or remove it before starting.`);
  }
  if (!Array.isArray(parsed)) throw new Error(`${basename(filePath)} must contain a JSON array of title orders.`);
  return parsed;
};

const highestNumber = (values, pattern) => values.reduce((highest, value) => {
  const match = typeof value === 'string' ? pattern.exec(value) : null;
  return match ? Math.max(highest, Number(match[1])) : highest;
}, 0);

export const openTitleStore = (filePath = defaultTitlesFile) => {
  const titles = readTitles(filePath);
  const documentsDirectory = `${filePath}.files`;

  const nextId = () => `T-${highestNumber(titles.map((title) => title?.id), /^T-(\d+)$/) + 1}`;
  const nextFileNumber = () => `TP-${String(highestNumber(titles.map((title) => title?.fileNumber), /^TP-(\d+)$/) + 1).padStart(4, '0')}`;
  const nextDocumentId = (title) => `D-${highestNumber((title.documents ?? []).map((document) => document?.id), /^D-(\d+)$/) + 1}`;

  const persist = () => {
    mkdirSync(dirname(filePath), { recursive: true });
    const temporary = `${filePath}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(titles, null, 2)}\n`, 'utf8');
    renameSync(temporary, filePath);
  };

  const changeStatus = (id, status, note) => {
    const title = titles.find((entry) => entry?.id === id);
    if (!title) return null;
    if (!titleStatuses.includes(status)) return { error: `Unknown status. Choose ${titleStatuses.join(', ')}.` };
    if (title.status !== status) {
      title.status = status;
      title.activity ??= [];
      title.activity.push({ status, at: new Date().toISOString(), note: textOrNull(note) });
      persist();
    }
    return { title };
  };

  const addDocument = (id, name, text) => {
    const title = titles.find((entry) => entry?.id === id);
    if (!title) return null;
    if (typeof name !== 'string' || !name.trim()) return { error: 'Add a document name.' };
    title.documents ??= [];
    const document = { id: nextDocumentId(title), name: name.trim(), status: 'missing', receivedAt: null };
    const body = typeof text === 'string' ? text.trim() : '';
    if (body) document.text = body;
    title.documents.push(document);
    persist();
    return { title };
  };

  const receiveDocument = (id, index) => {
    const title = titles.find((entry) => entry?.id === id);
    const document = title?.documents?.[index];
    if (!document) return null;
    document.status = 'received';
    document.receivedAt = new Date().toISOString();
    persist();
    return { title };
  };

  const uploadDocument = (id, input) => {
    const title = titles.find((entry) => entry?.id === id);
    if (!title) return null;
    const fileName = typeof input?.fileName === 'string' ? input.fileName.split(/[\\/]/).pop().trim() : '';
    const extension = extname(fileName).toLowerCase();
    const type = documentFileTypes.get(extension);
    if (!type) return { error: 'Choose a PDF, PNG, JPG, or JPEG file.' };
    if (!Buffer.isBuffer(input?.data) || input.data.length === 0) return { error: 'Choose a file to upload.' };
    if (input.data.length > maxDocumentFileSize) return { error: 'Files must be 10 MB or smaller.' };

    title.documents ??= [];
    const explicitName = typeof input?.documentName === 'string' ? input.documentName.trim() : '';
    const name = explicitName || fileName.slice(0, -extension.length) || fileName;
    const existing = title.documents.find((entry) => typeof entry?.name === 'string' && normalize(entry.name) === normalize(name));
    const document = existing ?? { id: nextDocumentId(title), name, status: 'missing', receivedAt: null };
    const previousStorageName = document.file?.storageName;
    const storageName = `${randomUUID()}${extension}`;
    mkdirSync(documentsDirectory, { recursive: true });
    writeFileSync(join(documentsDirectory, storageName), input.data, { flag: 'wx' });
    if (!existing) title.documents.push(document);
    document.status = 'received';
    document.receivedAt = new Date().toISOString();
    document.file = { name: fileName, size: input.data.length, type, storageName };
    title.activity ??= [];
    title.activity.push({ type: 'document-upload', at: document.receivedAt, note: `${document.name}: ${fileName}` });
    persist();
    if (previousStorageName) rmSync(join(documentsDirectory, previousStorageName), { force: true });
    return { title, document };
  };

  const readDocumentFile = (id, index) => {
    const document = titles.find((entry) => entry?.id === id)?.documents?.[index];
    if (!document?.file) return null;
    try {
      return { file: document.file, data: readFileSync(join(documentsDirectory, document.file.storageName)) };
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  };

  const deleteDocumentFile = (id, index) => {
    const title = titles.find((entry) => entry?.id === id);
    const document = title?.documents?.[index];
    if (!document?.file) return null;
    const { storageName, name: fileName } = document.file;
    delete document.file;
    document.status = 'missing';
    document.receivedAt = null;
    title.activity ??= [];
    title.activity.push({ type: 'document-delete', at: new Date().toISOString(), note: `${document.name}: ${fileName}` });
    persist();
    rmSync(join(documentsDirectory, storageName), { force: true });
    return { title, document };
  };

  const recordExtraction = (id, index, extraction, activity) => {
    const title = titles.find((entry) => entry?.id === id);
    const document = title?.documents?.[index];
    if (!document) return null;
    document.extraction = extraction;
    title.activity ??= [];
    title.activity.push(activity);
    persist();
    return { title, extraction };
  };

  const acceptExtraction = (id, index, fieldNames, patch, activity) => {
    const title = titles.find((entry) => entry?.id === id);
    const document = title?.documents?.[index];
    if (!document?.extraction) return null;
    Object.assign(title, patch);
    for (const field of document.extraction.fields ?? []) {
      if (fieldNames.includes(field.field)) field.decision = 'accepted';
    }
    title.activity ??= [];
    title.activity.push(activity);
    persist();
    return { title, extraction: document.extraction };
  };

  const rejectExtraction = (id, index, fieldNames, activity) => {
    const title = titles.find((entry) => entry?.id === id);
    const document = title?.documents?.[index];
    if (!document?.extraction) return null;
    for (const field of document.extraction.fields ?? []) {
      if (fieldNames.includes(field.field)) field.decision = 'rejected';
    }
    title.activity ??= [];
    title.activity.push(activity);
    persist();
    return { title, extraction: document.extraction };
  };

  return {
    list: () => titles.slice(),
    get: (id) => titles.find((title) => title?.id === id) ?? null,
    create: (input) => {
      const validated = validateTitleInput(input);
      if (validated.error) return { error: validated.error };
      if (validated.loanNumber && input?.overrideDuplicates !== true) {
        const property = normalize(validated.property);
        const loanNumber = normalize(validated.loanNumber);
        const duplicates = titles.filter((title) => (
          typeof title?.loanNumber === 'string'
          && normalize(title.property) === property
          && normalize(title.loanNumber) === loanNumber
        )).map((title) => ({
          id: title.id,
          fileNumber: title.fileNumber,
          property: title.property,
          loanNumber: title.loanNumber,
        }));
        if (duplicates.length) return { duplicates };
      }
      const title = {
        id: nextId(),
        fileNumber: nextFileNumber(),
        property: validated.property,
        county: validated.county,
        parcelId: validated.parcelId,
        legalDescription: validated.legalDescription,
        transactionType: validated.transactionType,
        buyer: validated.buyer,
        seller: validated.seller,
        lender: validated.lender,
        loanNumber: validated.loanNumber,
        loanAmount: validated.loanAmount,
        salesPrice: validated.salesPrice,
        closingDate: validated.closingDate,
        status: 'open',
        activity: [],
        documents: [],
      };
      titles.push(title);
      persist();
      return { title };
    },
    changeStatus,
    complete: (id) => changeStatus(id, 'complete')?.title ?? null,
    addDocument,
    receiveDocument,
    uploadDocument,
    readDocumentFile,
    deleteDocumentFile,
    recordExtraction,
    acceptExtraction,
    rejectExtraction,
  };
};

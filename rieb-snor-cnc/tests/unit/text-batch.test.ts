import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConvertInput } from '../../src/features/text/convert';
import type { Polygon } from '../../src/types/geometry';

// Drawing text needs a canvas and building parts needs a worker. Everything else here is the real thing.
const hook = vi.hoisted(() => ({
  active: 0, maxActive: 0, inputs: [] as { text: string; fontId: string; refHeight: number; align: string; lineGap: number; tracking: number }[],
  /** While set, conversions wait for it, so a test can act in the middle of one. */
  gate: null as Promise<void> | null,
  failOn: '' as string,
  /** The error class the store under test knows; a test that resets modules gets another copy of it. */
  fail: (() => new Error('not set')) as () => Error
}));

vi.mock('../../src/services/db', async importOriginal => ({
  ...(await importOriginal<typeof import('../../src/services/db')>()),
  saveProject: vi.fn(async () => undefined),
  saveProjectChecked: vi.fn(async () => undefined),
  saveProfiles: vi.fn(async () => undefined),
  listProjects: vi.fn(async () => [])
}));

vi.mock('../../src/features/text/convert', async importOriginal => ({
  ...(await importOriginal<typeof import('../../src/features/text/convert')>()),
  textToRings: vi.fn(async (input: ConvertInput) => {
    hook.inputs.push({ text: input.text, fontId: input.font.id, refHeight: input.refHeight, align: input.align, lineGap: input.lineGap, tracking: input.tracking });
    hook.active++;
    hook.maxActive = Math.max(hook.maxActive, hook.active);
    await (hook.gate ?? Promise.resolve());
    await new Promise(r => setTimeout(r));
    hook.active--;
    if (input.text === hook.failOn) throw hook.fail();
    const h = input.refHeight;
    const rings: Polygon[] = input.text === 'NO-SHAPES' ? [] : [[[0, 0], [h, 0], [h, h], [0, h], [0, 0]]];
    return { rings, pxPerMm: 0, refMeasured: h, lines: 1, method: 'outline' as const };
  })
}));

vi.mock('../../src/services/engine-client', async () => {
  const { buildParts } = await import('../../src/engines/geometry-engine/parts');
  class JobCancelled extends Error {}
  return { JobCancelled, startJob: vi.fn((job: { polys: Polygon[] }) => ({ promise: Promise.resolve(buildParts(job.polys)), cancel: () => undefined })) };
});

const { answer, confirmStore } = await import('../../src/stores/confirm-store');
const { commit, flushSave, loadInto, projectStore, undo } = await import('../../src/stores/project-store');
const { uiStore } = await import('../../src/stores/ui-store');
const { createProject, freshDocument } = await import('../../src/app/actions');
const { installSession } = await import('../../src/app/session');
const { newProject } = await import('../../src/features/nesting/model');
const batch = await import('../../src/features/text/batch-store');
const { addAllToProject, addPreset, addRow, batchStage, batchStore, canAddAll, convertAll, deletePreset, editPreset, editRow, hasTypedRows, hasUnaddedResults, movePreset, newJob, removeRow, resetBatch, stopConversion, typedViews, viewRow } = batch;
const { defaultPresets, MAX_PRESETS, parsePresets } = await import('../../src/features/text/presets');
const { BUNDLED_FONTS, TextRenderError } = await import('../../src/features/text/render');
const { editText, textStore } = await import('../../src/features/text/text-store');

installSession();
hook.fail = () => new TextRenderError('missing', 'ក');

const PRESET_KEY = 'rieb-snor.text-presets';

const later = () => new Promise(r => setTimeout(r, 5));
const fonts = () => textStore.get().fonts;
const views = () => typedViews(batchStore.get(), fonts());
const rows = () => batchStore.get().rows;
const designs = () => projectStore.get().project.designs;

/** Fresh rows with these texts, in these styles (the first style when not given). */
function type(...list: (string | [string, string])[]): void {
  resetBatch();
  list.forEach((item, i) => {
    const [text, presetId] = typeof item === 'string' ? [item, undefined] : item;
    const id = i === 0 ? rows()[0].id : addRow();
    editRow(id, { text, ...(presetId ? { presetId } : {}) });
  });
}

function deferred() {
  let open: () => void = () => undefined;
  const promise = new Promise<void>(r => { open = r; });
  return { promise, open };
}

beforeEach(async () => {
  hook.active = hook.maxActive = 0; hook.inputs = []; hook.gate = null; hook.failOn = '';
  localStorage.removeItem(PRESET_KEY);
  batchStore.patch({ presets: defaultPresets() });
  await createProject();
});

describe('style presets', () => {
  const good = { id: 'a', name: 'Big', fontId: 'moul-400', refGlyph: 'ក', refHeight: 100, align: 'left', lineGap: 5 };

  it('fall back to the three defaults on missing, broken or useless storage', () => {
    for (const raw of [null, '', 'not json{', '{}', '42', '[]', '[null, 1, "x"]', JSON.stringify([{ ...good, refHeight: 1 }])]) {
      expect(parsePresets(raw).map(p => p.id), String(raw)).toEqual(['heading', 'subtitle', 'small']);
    }
  });

  it('default to fonts the app ships, at the agreed sizes', () => {
    const list = defaultPresets();
    expect(list.map(p => [p.fontId, p.refGlyph, p.refHeight, p.align, p.lineGap])).toEqual([
      ['moul-400', 'ក', 200, 'center', 20], ['battambang-700', 'ក', 120, 'center', 20], ['battambang-400', 'ក', 60, 'center', 15]
    ]);
    for (const p of list) expect(BUNDLED_FONTS.some(f => f.id === p.fontId), p.fontId).toBe(true);
  });

  it('drop only the entries that break the rules', () => {
    const bad = [
      { ...good, id: 'h1', refHeight: 4.9 }, { ...good, id: 'h2', refHeight: 1000.1 }, { ...good, id: 'h3', refHeight: '100' },
      { ...good, id: 'g1', refGlyph: '' }, { ...good, id: 'g2', refGlyph: '   ' }, { ...good, id: 'g3', refGlyph: 'កខគឃង' },
      { ...good, id: 'al', align: 'justify' }, { ...good, id: 'gp', lineGap: -1 }, { ...good, id: 'nm', name: ' ' }, { ...good, id: '' }, { ...good, id: 'ft', fontId: '' }
    ];
    expect(parsePresets(JSON.stringify([good, ...bad, { ...good, name: 'same id' }])).map(p => p.id)).toEqual(['a']);
  });

  it('accept the limits of the rules and keep at most six', () => {
    const edge = [{ ...good, id: 'min', refHeight: 5 }, { ...good, id: 'max', refHeight: 1000 }, { ...good, id: 'four', refGlyph: 'កខគឃ' }];
    expect(parsePresets(JSON.stringify(edge)).map(p => p.id)).toEqual(['min', 'max', 'four']);
    const many = Array.from({ length: 9 }, (_, i) => ({ ...good, id: `p${i}` }));
    expect(parsePresets(JSON.stringify(many))).toHaveLength(MAX_PRESETS);
  });

  it('keep the name of a font that is not here rather than swapping it, and carry nothing but the known fields', () => {
    const [p] = parsePresets(JSON.stringify([{ ...good, fontId: 'file-gone', text: 'អក្សរចាស់', rows: ['ចាស់'] }]));
    expect(p.fontId).toBe('file-gone');
    expect(JSON.stringify(p)).not.toContain('ចាស់');
  });

  it('can be added up to six, renamed, edited, reordered and deleted, and are saved each time', () => {
    while (addPreset());
    expect(batchStore.get().presets).toHaveLength(MAX_PRESETS);
    const [a, b] = batchStore.get().presets;
    expect(editPreset(a.id, { name: 'ធំ', refHeight: 300 })).toBe(true);
    movePreset(a.id, 1);
    expect(batchStore.get().presets.slice(0, 2).map(p => p.id)).toEqual([b.id, a.id]);
    deletePreset(b.id);
    const saved = parsePresets(localStorage.getItem(PRESET_KEY));
    expect(saved).toHaveLength(MAX_PRESETS - 1);
    expect(saved[0]).toMatchObject({ id: a.id, name: 'ធំ', refHeight: 300 });
  });

  it('refuse a change that would make them invalid, and always leave one', () => {
    const [a] = batchStore.get().presets;
    for (const part of [{ refHeight: 1 }, { refGlyph: '' }, { name: '  ' }, { lineGap: -5 }]) expect(editPreset(a.id, part), JSON.stringify(part)).toBe(false);
    expect(batchStore.get().presets[0]).toEqual(a);
    for (const p of batchStore.get().presets) deletePreset(p.id);
    expect(batchStore.get().presets).toHaveLength(1);
  });

  it('store the styles only: typed text and results are in no key at all', async () => {
    type('អក្សរសម្ងាត់');
    editText({ text: 'ពាក្យសម្ងាត់' });
    editPreset(batchStore.get().presets[0].id, { refHeight: 150 });
    await convertAll();
    expect(views()[0].result).not.toBeNull();
    const everything = Object.keys(localStorage).map(k => localStorage.getItem(k)).join('\n');
    expect(everything).not.toContain('សម្ងាត់');
    expect(localStorage.getItem(PRESET_KEY)).toContain('150');
    editText({ text: '' });
  });
});

describe('the old saved draft', () => {
  const load = async () => { vi.resetModules(); return import('../../src/features/text/text-store'); };

  beforeEach(() => { localStorage.removeItem('rieb-snor.text'); localStorage.removeItem('rieb-snor.text-settings'); });

  it('is removed on load, and its text never comes back', async () => {
    localStorage.setItem('rieb-snor.text', JSON.stringify({ v: 2, doc: 'old', text: 'អក្សរចាស់', fontId: 'moul-400', refGlyph: 'ខ', refHeight: 77, align: 'left', lineGap: 9, tracking: 3, join: false }));
    const { textStore: store } = await load();
    expect(localStorage.getItem('rieb-snor.text')).toBeNull();
    expect(store.get().text).toBe('');
    // Its settings are preferences of the Text tool, and stay; only they are written back.
    expect(store.get()).toMatchObject({ fontId: 'moul-400', refGlyph: 'ខ', refHeight: 77, align: 'left', lineGap: 9, tracking: 3, join: false });
    expect(localStorage.getItem('rieb-snor.text-settings')).not.toContain('ចាស់');
    // And they outlast the first start, when the old key is gone.
    expect((await load()).textStore.get().refHeight).toBe(77);
  });

  it('is removed even when it cannot be read', async () => {
    localStorage.setItem('rieb-snor.text', 'not json{');
    const { textStore: store } = await load();
    expect(localStorage.getItem('rieb-snor.text')).toBeNull();
    expect(store.get().text).toBe('');
  });

  it('is never written again, and typing is not saved', async () => {
    const { editText: edit } = await load();
    edit({ text: 'ថ្មី', refHeight: 88 });
    expect(localStorage.getItem('rieb-snor.text')).toBeNull();
    expect(localStorage.getItem('rieb-snor.text-settings')).toContain('88');
    expect(localStorage.getItem('rieb-snor.text-settings')).not.toContain('ថ្មី');
  });
});

describe('uploaded fonts', () => {
  const fontFile = (name: string, fill: number) =>
    ({ name, size: 10, arrayBuffer: async () => new Uint8Array(10).fill(fill).buffer }) as unknown as File;
  const session = async () => { vi.resetModules(); return import('../../src/features/text/render'); };
  beforeEach(() => {
    vi.stubGlobal('FontFace', class { load() { return Promise.resolve(); } });
    Object.defineProperty(document, 'fonts', { configurable: true, value: { add: () => undefined } });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('take their id from the file, so the same file after a reload finds its saved styles again', async () => {
    const first = await (await session()).loadFontFile(fontFile('shop.ttf', 1));
    const again = await (await session()).loadFontFile(fontFile('shop copy.ttf', 1));
    expect(first.id).toMatch(/^file-[0-9a-f]{24}$/);
    expect(again.id).toBe(first.id);
  });

  it('never give a different file the id of a font from an earlier session, so a saved style cannot silently change font', async () => {
    const first = await (await session()).loadFontFile(fontFile('shop.ttf', 1));
    const other = await (await session()).loadFontFile(fontFile('shop.ttf', 2));
    expect(other.id).not.toBe(first.id);
  });

  it('are listed once when the same file is chosen twice in one session', async () => {
    const render = await session();
    const a = await render.loadFontFile(fontFile('shop.ttf', 3)), b = await render.loadFontFile(fontFile('shop.ttf', 3));
    expect(b).toBe(a);
    expect(render.uploadedBytes.get(a.id)).toBeDefined();
  });

  it('get an id for this session only where the browser cannot hash a file', async () => {
    vi.stubGlobal('crypto', {});
    const first = await (await session()).loadFontFile(fontFile('shop.ttf', 4));
    const second = await (await session()).loadFontFile(fontFile('shop.ttf', 4));
    expect(first.id).toMatch(/^file-[0-9a-z]+-1$/);
    expect(second.id).not.toBe(first.id);
  });
});

describe('leaving the page', () => {
  it('counts typed rows only, and no row once the job is cleared', () => {
    expect(hasTypedRows()).toBe(false);
    type('   ');
    expect(hasTypedRows()).toBe(false);
    type('ជួរមួយ');
    expect(hasTypedRows()).toBe(true);
    resetBatch();
    expect(hasTypedRows()).toBe(false);
  });
});

describe('converting all rows', () => {
  it('goes one row at a time, in order, with each row in its own style and Row n of N progress', async () => {
    type(['ជួរមួយ', 'heading'], ['ជួរពីរ', 'subtitle'], ['ជួរបី', 'small']);
    const seen: string[] = [];
    const off = batchStore.subscribe(() => { const b = batchStore.get().busy; if (b) seen.push(`${b.n}/${b.total}`); });
    await convertAll();
    off();
    expect(hook.maxActive).toBe(1);
    expect(hook.inputs).toEqual([
      { text: 'ជួរមួយ', fontId: 'moul-400', refHeight: 200, align: 'center', lineGap: 20, tracking: 0 },
      { text: 'ជួរពីរ', fontId: 'battambang-700', refHeight: 120, align: 'center', lineGap: 20, tracking: 0 },
      { text: 'ជួរបី', fontId: 'battambang-400', refHeight: 60, align: 'center', lineGap: 15, tracking: 0 }
    ]);
    expect([...new Set(seen)]).toEqual(['1/3', '2/3', '3/3']);
    expect(batchStore.get().busy).toBeNull();
    expect(views().every(v => v.result)).toBe(true);
    expect(batchStage(views())).toBe('review');
  });

  it('ignores blank rows and keeps rows already converted and unchanged', async () => {
    type('ក', '   ', 'ខ');
    await convertAll();
    expect(hook.inputs.map(i => i.text)).toEqual(['ក', 'ខ']);
    hook.inputs = [];
    editRow(rows()[2].id, { text: 'គ' });
    await convertAll();
    expect(hook.inputs.map(i => i.text)).toEqual(['គ']);
  });

  it('lets one failed row be fixed without losing the others, and blocks adding meanwhile', async () => {
    hook.failOn = 'ខូច';
    type('ល្អ', 'ខូច');
    await convertAll();
    const [ok, bad] = views();
    expect(ok.result).not.toBeNull();
    expect(bad.result).toBeNull();
    expect(bad.error).toMatchObject({ code: 'missing', detail: 'ក' });
    expect(batchStage(views())).toBe('review');
    expect(canAddAll(views())).toBe(false);
    expect(addAllToProject()).toBe(false);
    expect(designs()).toHaveLength(0);
    // The error belongs to that text; changing the row clears it.
    editRow(bad.row.id, { text: 'ល្អដែរ' });
    expect(views()[1].error).toBeNull();
  });

  it('does not convert a row whose font is missing, and never gives it another font', async () => {
    const { id } = batchStore.get().presets[2];
    editPreset(id, { fontId: 'file-gone-1' });
    type(['ល្អ', 'heading'], ['គ្មានពុម្ព', id]);
    expect(views()[1].problem).toBe('font');
    expect(views()[1].font).toBeNull();
    await convertAll();
    expect(hook.inputs.map(i => i.text)).toEqual(['ល្អ']);
    expect(views()[1].result).toBeNull();
    expect(addAllToProject()).toBe(false);
    expect(designs()).toHaveLength(0);
    // Back on a font that exists, the same row can go ahead.
    editPreset(id, { fontId: 'battambang-400' });
    await convertAll();
    expect(hook.inputs.at(-1)).toMatchObject({ text: 'គ្មានពុម្ព', fontId: 'battambang-400' });
    expect(canAddAll(views())).toBe(true);
  });

  it('leaves rows of a deleted style without a style instead of moving them to another', async () => {
    type(['ក', 'small']);
    deletePreset('small');
    expect(views()[0].problem).toBe('preset');
    await convertAll();
    expect(hook.inputs).toEqual([]);
    expect(canAddAll(views())).toBe(false);
  });

  it('holds back a row with too many characters', async () => {
    type('ក'.repeat(301));
    expect(views()[0].problem).toBe('long');
    await convertAll();
    expect(hook.inputs).toEqual([]);
  });
});

describe('stale results', () => {
  it('stop counting as soon as the row text changes, and are never added', async () => {
    type('ក', 'ខ');
    await convertAll();
    expect(canAddAll(views())).toBe(true);
    const n = projectStore.get().past.length;
    editRow(rows()[1].id, { text: 'ខខ' });
    expect(views()[1].result).toBeNull();
    expect(canAddAll(views())).toBe(false);
    expect(batchStage(views())).toBe('convert');
    expect(addAllToProject()).toBe(false);
    expect(designs()).toHaveLength(0);
    expect(projectStore.get().past.length).toBe(n);
  });

  it('stop counting when the style values or the row\'s style change, but not when a style is only renamed', async () => {
    type(['ក', 'heading']);
    await convertAll();
    editPreset('heading', { name: 'ឈ្មោះថ្មី' });
    expect(views()[0].result).not.toBeNull();
    for (const part of [{ refHeight: 201 }, { fontId: 'battambang-400' }, { refGlyph: 'ខ' }, { align: 'left' as const }, { lineGap: 21 }]) {
      const before = batchStore.get().presets.find(p => p.id === 'heading')!;
      editPreset('heading', part);
      expect(views()[0].result, JSON.stringify(part)).toBeNull();
      expect(addAllToProject()).toBe(false);
      editPreset('heading', before);
      expect(views()[0].result, 'same values again').not.toBeNull();
    }
    editRow(rows()[0].id, { presetId: 'small' });
    expect(views()[0].result).toBeNull();
    expect(designs()).toHaveLength(0);
  });

  it('are dropped when the row is edited while it is being converted', async () => {
    const gate = deferred();
    hook.gate = gate.promise;
    type('ក', 'ខ');
    const done = convertAll();
    await later();
    expect(batchStore.get().busy).toMatchObject({ n: 1, total: 2 });
    editRow(rows()[0].id, { text: 'កកក' });
    gate.open();
    await done;
    const [first, second] = views();
    expect(first.result).toBeNull();
    expect(batchStore.get().results[first.row.id]).toBeUndefined();
    expect(second.result).not.toBeNull();
    expect(addAllToProject()).toBe(false);
  });

  it('are dropped when the row is deleted while it is being converted', async () => {
    const gate = deferred();
    hook.gate = gate.promise;
    type('ក', 'ខ');
    const id = rows()[0].id;
    const done = convertAll();
    await later();
    removeRow(id);
    gate.open();
    await done;
    expect(batchStore.get().results[id]).toBeUndefined();
    expect(views().map(v => v.row.text)).toEqual(['ខ']);
    expect(views()[0].result).not.toBeNull();
  });

  it('are ignored even if something put an old result back under the row', async () => {
    type('ក');
    await convertAll();
    const id = rows()[0].id, result = batchStore.get().results[id];
    editRow(id, { text: 'ខ' });
    batchStore.patch({ results: { [id]: result } });
    expect(viewRow(rows()[0], batchStore.get(), fonts()).result).toBeNull();
    expect(addAllToProject()).toBe(false);
  });

  it('never come from a conversion that was stopped', async () => {
    const gate = deferred();
    hook.gate = gate.promise;
    type('ក');
    const done = convertAll();
    await later();
    stopConversion();
    expect(batchStore.get().busy).toBeNull();
    gate.open();
    await done;
    expect(views()[0].result).toBeNull();
    expect(batchStore.get().busy).toBeNull();
  });

  it('block adding when a row has an error-level check', async () => {
    type('ក', 'NO-SHAPES');
    await convertAll();
    expect(views()[1].result?.summary.checks.map(c => c.severity)).toContain('error');
    expect(canAddAll(views())).toBe(false);
    expect(addAllToProject()).toBe(false);
    expect(designs()).toHaveLength(0);
  });
});

describe('adding all rows', () => {
  it('is one commit with one design per row, and one undo takes them all out', async () => {
    commit(p => ({ ...p, name: 'before' }));
    type(['ក', 'heading'], ['ខ', 'subtitle'], ['គ', 'small']);
    await convertAll();
    const past = projectStore.get().past.length;
    uiStore.patch({ dialog: { tool: 'text' } });

    expect(addAllToProject()).toBe(true);

    const added = designs();
    expect(added.map(d => d.name)).toEqual(['ក', 'ខ', 'គ']);
    expect(new Set(added.map(d => d.id)).size).toBe(3);
    expect(added.map(d => d.parts[0].bbox.x1)).toEqual([200, 120, 60]);
    expect(projectStore.get().past.length).toBe(past + 1);
    expect(uiStore.get().dialog).toBeNull();
    expect(uiStore.get().section).toBe('nest');
    expect(uiStore.get().toast?.text).toContain('3');

    undo();
    expect(designs()).toHaveLength(0);
    expect(projectStore.get().project.name).toBe('before');
  });

  it('gives two identical rows two separate designs', async () => {
    type('ក', 'ក');
    await convertAll();
    addAllToProject();
    expect(designs()).toHaveLength(2);
    expect(designs()[0].id).not.toBe(designs()[1].id);
  });

  it('clears the rows and results, keeps the styles, and writes the outlines at once', async () => {
    const { saveProjectChecked } = await import('../../src/services/db');
    editPreset('small', { name: 'តូចបំផុត' });
    type('ក');
    await convertAll();
    vi.mocked(saveProjectChecked).mockClear();
    addAllToProject();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].text).toBe('');
    expect(batchStore.get().results).toEqual({});
    expect(batchStore.get().presets.find(p => p.id === 'small')?.name).toBe('តូចបំផុត');
    await flushSave();
    expect(saveProjectChecked).toHaveBeenCalled();
  });

  it('does nothing with no rows, or while converting', async () => {
    resetBatch();
    expect(addAllToProject()).toBe(false);
    type('ក');
    await convertAll();
    batchStore.patch({ busy: { n: 1, total: 1, stage: 'render', done: 0, lines: 1 } });
    expect(addAllToProject()).toBe(false);
    batchStore.patch({ busy: null });
    expect(designs()).toHaveLength(0);
  });
});

describe('every job starts fresh', () => {
  const typedPresetState = async () => {
    editPreset('heading', { name: 'ឈ្មោះខ្ញុំ' });
    editText({ text: 'អក្សរក្នុងឧបករណ៍' });
    type('ក', 'ខ');
    await convertAll();
    expect(Object.keys(batchStore.get().results)).toHaveLength(2);
  };
  const expectFresh = () => {
    expect(rows()).toHaveLength(1);
    expect(rows()[0].text).toBe('');
    expect(batchStore.get().results).toEqual({});
    expect(batchStore.get().errors).toEqual({});
    expect(batchStore.get().busy).toBeNull();
    expect(textStore.get().text).toBe('');
    // Styles and the font list are not part of a job.
    expect(batchStore.get().presets[0].name).toBe('ឈ្មោះខ្ញុំ');
    expect(textStore.get().fonts.length).toBeGreaterThan(90);
  };

  it('createProject() clears rows and results but keeps the styles', async () => {
    await typedPresetState();
    await createProject();
    expectFresh();
  });

  it('loadInto() clears rows and results but keeps the styles', async () => {
    await typedPresetState();
    loadInto(newProject('another'));
    expectFresh();
  });

  it('loadInto() of the same document clears them too: nothing survives by document', async () => {
    await typedPresetState();
    loadInto(projectStore.get().project);
    expectFresh();
  });

  it('new work in an untouched document, which is reused without a switch, starts empty too', async () => {
    await typedPresetState();
    expect(projectStore.get().pristine).toBe(true);
    const id = projectStore.get().project.id;
    expect(await freshDocument()).toBe(true);
    expect(projectStore.get().project.id).toBe(id);
    expectFresh();
  });

  it('a conversion still running for the previous document lands nowhere', async () => {
    const gate = deferred();
    hook.gate = gate.promise;
    type('ក');
    const done = convertAll();
    await later();
    await createProject();
    gate.open();
    await done;
    expect(batchStore.get().results).toEqual({});
    expect(batchStore.get().busy).toBeNull();
    expect(designs()).toHaveLength(0);
  });

  it('New job asks first when rows are typed, and clears them only on yes', async () => {
    await typedPresetState();
    const no = newJob();
    await later();
    expect(confirmStore.get()).not.toBeNull();
    answer(false);
    await no;
    expect(rows()).toHaveLength(2);
    expect(Object.keys(batchStore.get().results)).toHaveLength(2);

    const yes = newJob();
    await later();
    answer(true);
    await yes;
    expect(rows()).toHaveLength(1);
    expect(rows()[0].text).toBe('');
    expect(batchStore.get().results).toEqual({});
  });

  it('New job asks nothing when no row is typed', async () => {
    type('   ');
    await newJob();
    expect(confirmStore.get()).toBeNull();
    expect(rows()[0].text).toBe('');
  });

  it('closing warns only about converted rows that were not added', async () => {
    type('ក');
    expect(hasUnaddedResults()).toBe(false);
    await convertAll();
    expect(hasUnaddedResults()).toBe(true);
    // Edited after converting: the outlines no longer count, so there is nothing to lose.
    editRow(rows()[0].id, { text: 'ខ' });
    expect(hasUnaddedResults()).toBe(false);
    await convertAll();
    addAllToProject();
    expect(hasUnaddedResults()).toBe(false);
  });
});

describe('rows', () => {
  it('a new row takes the style of the row above it', () => {
    type(['ក', 'small']);
    const id = addRow();
    expect(rows().find(r => r.id === id)?.presetId).toBe('small');
  });

  it('there is always a row to type in', () => {
    type('ក');
    removeRow(rows()[0].id);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].text).toBe('');
  });

  it('removing a row removes its result', async () => {
    type('ក', 'ខ');
    await convertAll();
    const id = rows()[0].id;
    removeRow(id);
    expect(batchStore.get().results[id]).toBeUndefined();
    expect(canAddAll(views())).toBe(true);
  });
});

describe('several kinds of text in the Text tool', async () => {
  const tool = await import('../../src/features/design/text-tool');
  const { currentDoc } = await import('../../src/features/design/actions');
  const { designStore } = await import('../../src/features/design/design-store');
  const { toPolygons } = await import('../../src/engines/vector-engine/document');
  const { seedRows } = batch;
  const items = () => currentDoc().layers.flatMap(l => l.items);
  const topLeft = (item: Parameters<typeof toPolygons>[0][number]) => {
    const pts = toPolygons([item]).closed.flat();
    return [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1]))];
  };

  it('stacks rows down the page, each aligned within the widest', () => {
    expect(tool.stackOnPage([10, 5], [{ w: 200, h: 200, align: 'center' }, { w: 120, h: 120, align: 'left' }, { w: 60, h: 60, align: 'right' }]))
      .toEqual([[10, 5], [10, 225], [150, 365]]);
  });

  it('puts every row on the page as text curves in one undo step, then starts an empty job', async () => {
    tool.textTool.patch({ at: [10, 5] });
    type(['ក', 'heading'], ['ខ', 'subtitle'], ['គ', 'small']);
    const past = projectStore.get().past.length;

    expect(await tool.convertRowsToCurves()).toBe(true);

    const placed = items();
    expect(placed.map(i => i.name)).toEqual(['ក', 'ខ', 'គ']);
    expect(placed.map(i => (i.type === 'path' ? [i.text?.font, i.text?.refHeight, i.text?.tracking] : null)))
      .toEqual([['moul-400', 200, 0], ['battambang-700', 120, 0], ['battambang-400', 60, 0]]);
    expect(placed.map(topLeft)).toEqual([[10, 5], [50, 225], [80, 365]]);
    expect(designStore.get().selected).toEqual(placed.map(i => i.id));
    expect(projectStore.get().past.length).toBe(past + 1);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].text).toBe('');
    expect(uiStore.get().toast?.text).toContain('3');

    undo();
    expect(items()).toHaveLength(0);
  });

  it('puts nothing on the page when a row fails, and keeps the rows to fix', async () => {
    hook.failOn = 'ខ';
    type('ក', 'ខ');
    const past = projectStore.get().past.length;
    expect(await tool.convertRowsToCurves()).toBe(false);
    expect(items()).toHaveLength(0);
    expect(projectStore.get().past.length).toBe(past);
    expect(rows().map(r => r.text)).toEqual(['ក', 'ខ']);
    expect(views()[1].error?.code).toBe('missing');
  });

  it('does not start while a row cannot be converted as it stands', async () => {
    type('ក', 'ខ'.repeat(400));
    expect(batch.rowsReady()).toBe(false);
    expect(await tool.convertRowsToCurves()).toBe(false);
    expect(hook.inputs).toHaveLength(0);
    resetBatch();
    expect(batch.rowsReady()).toBe(false);
  });

  it('puts nothing on the page when stopped, or when another document opens meanwhile', async () => {
    for (const interrupt of [() => batch.stopConversion(), () => createProject()]) {
      const gate = deferred();
      hook.gate = gate.promise;
      type('ក', 'ខ');
      const done = tool.convertRowsToCurves();
      await later();
      await interrupt();
      gate.open();
      expect(await done).toBe(false);
      expect(items()).toHaveLength(0);
      hook.gate = null;
    }
  });

  it('offers a row for each style, up to four, only in an untouched job', () => {
    resetBatch();
    const first = rows()[0].id;
    seedRows();
    expect(rows().map(r => r.presetId)).toEqual(['heading', 'subtitle', 'small']);
    expect(rows()[0].id).toBe(first);
    addPreset(); addPreset();
    resetBatch();
    seedRows();
    expect(rows()).toHaveLength(4);
    type('ក');
    seedRows();
    expect(rows()).toHaveLength(1);
  });

  it('remembers the choice of rows, never the text, and changes existing curves as one text', async () => {
    tool.setTextRows(true);
    expect(localStorage.getItem('rieb-snor.text-tool-rows')).toBe('1');
    expect(tool.usingRows(tool.textTool.get())).toBe(true);
    type('ក');
    expect(await tool.convertRowsToCurves()).toBe(true);
    tool.textTool.patch({ editing: items()[0].id });
    expect(tool.usingRows(tool.textTool.get())).toBe(false);
    tool.textTool.patch({ editing: null });
    tool.setTextRows(false);
    expect(localStorage.getItem('rieb-snor.text-tool-rows')).toBe('0');
  });
});

describe("a row's own font and size", () => {
  const own = () => { type(['ក', 'heading'], ['ខ', 'heading']); editRow(rows()[0].id, { fontId: 'battambang-400', refHeight: 150 }); };

  it('apply to that row alone, leave the saved style as it was, and are what the row converts with', async () => {
    own();
    expect(views().map(v => [v.preset?.fontId, v.preset?.refHeight, v.font?.id])).toEqual([['battambang-400', 150, 'battambang-400'], ['moul-400', 200, 'moul-400']]);
    expect(batchStore.get().presets.find(p => p.id === 'heading')).toMatchObject({ fontId: 'moul-400', refHeight: 200 });
    expect(JSON.parse(localStorage.getItem(PRESET_KEY) ?? '[]').find((p: { id: string }) => p.id === 'heading')?.refHeight ?? 200).toBe(200);
    await convertAll();
    expect(hook.inputs.map(x => [x.fontId, x.refHeight])).toEqual([['battambang-400', 150], ['moul-400', 200]]);
  });

  it('make a converted row stale when changed', async () => {
    type('ក');
    await convertAll();
    expect(canAddAll(views())).toBe(true);
    editRow(rows()[0].id, { refHeight: 99 });
    expect(views()[0].result).toBeNull();
    expect(canAddAll(views())).toBe(false);
    editRow(rows()[0].id, { fontId: 'battambang-700' });
    await convertAll();
    expect(hook.inputs.at(-1)).toMatchObject({ fontId: 'battambang-700', refHeight: 99 });
  });

  it('give way to the style chosen next', () => {
    own();
    const id = rows()[0].id;
    editRow(id, { presetId: 'small' });
    expect(rows()[0]).toEqual({ id, text: 'ក', presetId: 'small' });
    expect(views()[0].preset).toMatchObject({ fontId: 'battambang-400', refHeight: 60 });
  });

  it('carry on to the row added after it', () => {
    own();
    removeRow(rows()[1].id);
    const id = addRow();
    expect(rows().find(r => r.id === id)).toEqual({ id, text: '', presetId: 'heading', fontId: 'battambang-400', refHeight: 150 });
  });

  it('ignore a size out of range, and block a font that is gone without drawing in another', () => {
    type('ក');
    const id = rows()[0].id;
    editRow(id, { refHeight: 1 });
    editRow(id, { refHeight: 5000 });
    expect(rows()[0].refHeight).toBeUndefined();
    editRow(id, { fontId: 'file-gone-1' });
    expect(views()[0]).toMatchObject({ problem: 'font', font: null, key: null });
    expect(views()[0].preset?.fontId).toBe('file-gone-1');
  });

  it('are gone with the rows on a new job', async () => {
    own();
    const yes = newJob();
    await later();
    answer(true);
    expect(await yes).toBe(true);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toEqual({ id: rows()[0].id, text: '', presetId: 'heading' });
  });
});

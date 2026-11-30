// The panel steps aside when the screen answers, and offers Undo after a save.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let ui: typeof import('../src/ui/ui');
let conv: typeof import('../src/voice/conversation');
let store: typeof import('../src/store/store');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  ui = await import('../src/ui/ui');
  await store.init();
  store.setLang('hi');
});

describe('compactAfter: when the screen answers, the panel shrinks', () => {
  const base = { text: 'यह स्टॉक है।', buttons: [] as never[] };
  it('a reply that opens a screen and asks nothing: compact on a phone, where the open chat would cover it', () => expect(ui.compactAfter({ ...base, nav: 'stock' }, false)).toBe(true));
  it('on a wide screen the chat stays open beside the screen it opened', () => expect(ui.compactAfter({ ...base, nav: 'stock' }, false, true)).toBe(false));
  it('a reply that carries its own chart or table stays open, so there is something to follow while it is spoken', () => {
    expect(ui.compactAfter({ ...base, nav: 'insights', card: { kind: 'chart', title: 'x', bars: [{ label: 'a', value: 1 }] } }, false)).toBe(false);
  });
  it('with answer buttons, a share link, a pending question or no screen: full', () => {
    expect(ui.compactAfter({ ...base, nav: 'stock', buttons: [{ label: 'हाँ', intent: { type: 'yes' } }] }, false)).toBe(false);
    expect(ui.compactAfter({ ...base, nav: 'bill', share: 'https://wa.me/?text=x' }, false)).toBe(false);
    expect(ui.compactAfter({ ...base, nav: 'stock' }, true)).toBe(false);
    expect(ui.compactAfter(base, false)).toBe(false);
  });
  it('showReply sets it; the next turn and expand() clear it', () => {
    ui.showReply(conv.handle('स्टॉक दिखाओ'));
    expect(ui.getUI().compact).toBe(true);
    ui.expand();
    expect(ui.getUI().compact).toBe(false);
    ui.showReply(conv.handle('स्टॉक दिखाओ'));
    ui.addTurn({ who: 'me', text: 'दो पत्ते डोलो' });
    expect(ui.getUI().compact).toBe(false);
  });
});

describe('"Saved" with Undo after a change', () => {
  it('a reply that saved something carries that activity, until the next turn', () => {
    ui.addTurn({ who: 'me', text: 'ज़िंकोविट नहीं है' });
    ui.showReply(conv.handle('ज़िंकोविट नहीं है'));
    const last = store.getState().activity.at(-1)!;
    expect(last.undo).toBeTruthy();
    expect(ui.getUI().saved).toBe(last.id);
    ui.addTurn({ who: 'me', text: 'स्टॉक दिखाओ' });
    expect(ui.getUI().saved).toBeNull();
  });
  it('a reply that saved nothing offers no Undo', () => {
    ui.addTurn({ who: 'me', text: 'स्टॉक दिखाओ' });
    ui.showReply(conv.handle('स्टॉक दिखाओ'));
    expect(ui.getUI().saved).toBeNull();
  });
});

describe('the owner can collapse the panel to a bar and expand it again', () => {
  it('collapse() makes it compact, expand() brings the conversation back', () => {
    expect(ui.getUI().compact).toBe(false);
    ui.collapse();
    expect(ui.getUI().compact).toBe(true);
    ui.expand();
    expect(ui.getUI().compact).toBe(false);
  });
});

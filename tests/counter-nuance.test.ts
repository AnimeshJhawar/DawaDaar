// The way a counter actually talks: past tense ("कल ... आए थे"), "बेचे", "की जगह", "कितने का", answers with a verb
// ("बीस आए थे"), "हाँ वही", "एक पत्ता और", "अगले साल मार्च". Each is read the way the owner meant it.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: typeof import('../src/store/store');
let conv: typeof import('../src/voice/conversation');
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  store = await import('../src/store/store');
  conv = await import('../src/voice/conversation');
  await store.init();
  store.setLang('hi'); (await import('../src/voice/say')).talkIn('hi');
});
const say = (t: string) => conv.handleAsync(t);
const stockNow = () => store.getState().batches.reduce((n, b) => n + b.qty, 0);

describe('"कल" with a past verb is yesterday: the delivery is recorded', () => {
  it.each(['कल डोलो के 20 पत्ते आए थे', 'डोलो के 20 पत्ते आए थे कल', 'कल शाम को डोलो के 20 पत्ते आए', 'कल डोलो के 20 पत्ते आए'])('"%s"', async (line) => {
    const r = await say(line);
    expect(r.text).toMatch(/एक्सपायरी/);
  });
  it('in English: "kal dolo ke 20 patte aaye the"', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    expect((await say('kal dolo ke 20 patte aaye the')).text).toMatch(/expiry/i);
  });
  it.each(['कल डोलो आएगा', 'डोलो कब आएगा', 'कल डोलो आ जाएगा'])('"%s" (still coming) records nothing', async (line) => {
    const before = stockNow();
    const r = await say(line);
    // The delivery's questions are not asked (a stock answer may still name the earliest expiry).
    expect(r.text).not.toMatch(/एक्सपायरी कब|कितने.*आए/);
    expect(stockNow()).toBe(before);
  });
});

describe('"बेचे" is the sale, not a medicine name', () => {
  it.each(['डोलो दो पत्ते बेचे', 'डोलो के दो पत्ते बेचे थे', 'अभी दो पत्ते डोलो बेचा'])('"%s"', async (line) => {
    const r = await say(line);
    expect(r.text).toMatch(/बिल में जोड़ा: डोलो 650 2 पत्ते/);
  });
});

describe('a customer asking for a medicine the shop lacks is a missed sale, in any tense', () => {
  it.each(['किसी ने ज़िंकोविट माँगी थी', 'कल दो लोग ज़िंकोविट पूछ के गए', 'एक आंटी ज़िंकोविट मांग रही थी'])('"%s"', async (line) => {
    const r = await say(line);
    expect(r.text).toMatch(/मिस नोट/);
    expect(store.getState().openBill.length).toBe(0);
  });
  it('in English: "customer zincovit maang raha tha"', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    const r = await say('customer zincovit maang raha tha');
    expect(store.getState().openBill.length).toBe(0);
    expect(r.text).not.toMatch(/^Zincovit\?$/);
  });
});

describe('the question asked is the one answered', () => {
  it.each(['डोलो कितने का है', 'डोलो का रेट क्या है', 'डोलो का दाम बताओ'])('"%s" gives the price', async (line) => {
    expect((await say(line)).text).toMatch(/₹33/);
  });
  it('"डोलो की जगह क्या दे सकते हैं" offers what can be given instead', async () => {
    const want = (await say('डोलो का कोई और')).text;
    expect((await say('डोलो की जगह क्या दे सकते हैं')).text).toBe(want);
  });
  it.each(['कौन सी दवा खत्म हो रही है', 'कौन कौन सी दवा खत्म होने वाली है'])('"%s" lists what is running low', async (line) => {
    const want = (await say('कौन सी दवा कम है')).text;
    expect((await say(line)).text).toBe(want);
  });
  it('"डोलो आ जाए तो बताना" never puts it on the bill', async () => {
    await say('डोलो आ जाए तो बताना');
    await say('हाँ');
    expect(store.getState().openBill.length).toBe(0);
  });
});

describe('answers said with a verb or a filler', () => {
  it('"बीस आए थे" answers "कितने पत्ते आए?"', async () => {
    await say('डोलो का माल आ गया');
    expect((await say('बीस आए थे')).text).toMatch(/एक्सपायरी/);
  });
  it('"अगले साल मार्च" is March next year', async () => {
    await say('डोलो के 20 पत्ते आए');
    const next = new Date().getFullYear() + 1;
    expect((await say('अगले साल मार्च')).text).toContain(`03/${next}`);
  });
  it('"हाँ वही" is a yes', async () => {
    await say('शर्मा जी का दो सौ उधार');
    expect((await say('हाँ वही')).text).toMatch(/लिख दिया/);
  });
  it('"एक पत्ता और" adds one more strip', async () => {
    await say('दो पत्ते डोलो दे दो');
    expect((await say('एक पत्ता और')).text).toMatch(/डोलो 650 3 पत्ते/);
  });
  it.each(['नकद में दे दिए बिल बना दो', 'cash diya bill bana do', 'बिल बना दो नकद में'])('"%s" (no comma, as speech comes) takes the cash', async (line) => {
    await say('दो पत्ते डोलो दे दो');
    expect((await say(line)).text).toMatch(/नकद। बिल सेव कर दूं/);
  });
  it('"UPI से दिए बिल बना दो" takes UPI', async () => {
    await say('दो पत्ते डोलो दे दो');
    expect((await say('UPI से दिए बिल बना दो')).text).toMatch(/UPI। बिल सेव कर दूं/);
  });
  it('"बिल बना दो" alone still opens the bill', async () => {
    expect((await say('बिल बना दो')).text).toMatch(/ये रहा बिल/);
  });
  it('"नकद में दे दिए, बिल बना दो" takes the cash and finishes the bill', async () => {
    await say('दो पत्ते डोलो दे दो');
    expect((await say('नकद में दे दिए, बिल बना दो')).text).toMatch(/नकद। बिल सेव कर दूं/);
  });
});

describe('second sweep', () => {
  it.each(['वो आदमी डोलो के बारे में पूछ रहा था', 'एक ग्राहक डोलो पूछ रहा था', 'customer dolo ke baare mein puch raha tha'])('"%s" (a story) puts nothing on the bill', async (line) => {
    await say(line);
    await say('हाँ');
    expect(store.getState().openBill.length).toBe(0);
  });
  it.each(['customer dolo maang raha hai', 'ग्राहक डोलो मांग रहा है'])('"%s" (asking now, in stock) offers it for the bill, never a missed sale', async (line) => {
    const missedBefore = store.getState().demand.length;
    expect((await say(line)).text).toMatch(/स्टॉक में है.*बिल में जोड़ दूं/);
    await say('हाँ');
    expect(store.getState().openBill.length).toBe(1);
    expect(store.getState().demand.length).toBe(missedBefore);
  });
  it('"ग्राहक ज़िंकोविट मांग रहा है" (out of stock) is still a missed sale', async () => {
    expect((await say('ग्राहक ज़िंकोविट मांग रहा है')).text).toMatch(/मिस/);
  });
  it.each(['शर्मा जी कितना बाकी है', 'शर्मा जी का कितना बाकी है', 'शर्मा जी के कितने बाकी हैं'])('"%s" gives what Sharma ji owes', async (line) => {
    expect((await say(line)).text).toMatch(/शर्मा जी.*₹/);
  });
  it.each(['कौन सी दवा खत्म हो गई', 'क्या क्या खत्म हो गया'])('"%s" lists what is out', async (line) => {
    expect((await say(line)).text).toMatch(/खत्म|स्टॉक में नहीं/);
  });
  it('"तीन सौ लिखो" to "₹200 उधार लिख दूं?" asks again with ₹300', async () => {
    await say('शर्मा जी का दो सौ उधार');
    expect((await say('तीन सौ लिखो')).text).toMatch(/₹300/);
  });
  it('"how much is dolo" gives the price', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    expect((await say('how much is dolo')).text).toMatch(/₹33/);
  });
  it('"how much dolo is left" still gives the stock', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    expect((await say('how much dolo is left')).text).toMatch(/77 strips/);
  });
  it('"let me know when dolo comes" never bills', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say('let me know when dolo comes');
    await say('yes');
    expect(store.getState().openBill.length).toBe(0);
  });
  it('"yes that one" is a yes', async () => {
    store.setLang('en'); (await import('../src/voice/say')).talkIn('en');
    await say('sharma ji 200 credit');
    expect((await say('yes that one')).text).toMatch(/^Done\./);
  });
  it('"रहने दो ग्राहक चला गया" offers to cancel the open bill', async () => {
    await say('दो पत्ते डोलो दे दो');
    expect((await say('रहने दो ग्राहक चला गया')).text).toMatch(/रद्द/);
  });
});

describe('the new readings stay in their lane', () => {
  it('"हाँ दो" to "₹200 उधार लिख दूं?" is a yes, never ₹2', async () => {
    await say('शर्मा जी का दो सौ उधार');
    expect((await say('हाँ दो')).text).toMatch(/लिख दिया/);
  });
  it('"ग्राहक चला गया" with no bill open changes nothing and asks nothing', async () => {
    const r = await say('ग्राहक चला गया');
    expect(r.text).not.toMatch(/रद्द/);
  });
  it('"डोलो खत्म हो गई" is Dolo out of stock, not the shelf list', async () => {
    expect((await say('डोलो खत्म हो गई')).text).toMatch(/डोलो/);
  });
  it('"डोलो 2 पत्ते कल देना" (for tomorrow) is not put on today\'s bill', async () => {
    await say('डोलो 2 पत्ते कल देना');
    expect(store.getState().openBill.length).toBe(0);
  });
});

describe('the expiry refusal says what is true', () => {
  it('stock expiring this month is refused as "expires this month", not "already expired"', async () => {
    await say('डोलो के 20 पत्ते आए');
    const r = (await say('इस साल ' + ['जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'][new Date().getMonth()])).text;
    expect(r).toMatch(/इसी महीने/);
    expect(r).not.toMatch(/हो चुका/);
  });
  it('stock from a past month is still "already expired"', async () => {
    await say('डोलो के 20 पत्ते आए');
    expect((await say(`जनवरी ${new Date().getFullYear() - 1}`)).text).toMatch(/हो चुका/);
  });
});

describe('"when will it come"', () => {
  it.each(['डोलो कब तक आएगा', 'डोलो कब आएगी', 'when will dolo come'])('"%s" answers about Dolo, never the menu, and records nothing', async (line) => {
    const before = store.getState().batches.reduce((n, b) => n + b.qty, 0);
    const r = await say(line);
    expect(r.text).toMatch(/डोलो|Dolo/);
    expect(store.getState().batches.reduce((n, b) => n + b.qty, 0)).toBe(before);
  });
});

describe('a question word is never a customer name (heard on the real mic: "दोनों कितने का है")', () => {
  it.each(['दोनों कितने का है', 'ये कितने का है', 'शर्मा जी कितने का है', 'what is this how much'])('"%s" never looks up a customer called "कितने"', async (line) => {
    const r = await say(line);
    expect(r.text).not.toMatch(/कितने नाम का|ये नाम का|No customer called/);
  });
});

describe('a medicine\'s own strength is not a quantity (heard via Sarvam: "ग्राहक Dolo 650 मांग रहा है।")', () => {
  it('"ग्राहक Dolo 650 मांग रहा है।" with Dolo in stock offers it for the bill, not a missed sale', async () => {
    const missedBefore = store.getState().demand.length;
    expect((await say('ग्राहक Dolo 650 मांग रहा है।')).text).toMatch(/स्टॉक में है.*बिल में जोड़ दूं/);
    expect(store.getState().demand.length).toBe(missedBefore);
  });
  it('"ग्राहक डोलो 650 के 2 पत्ते मांग रहा है" (a quantity said) is not asked again', async () => {
    expect((await say('ग्राहक डोलो 650 के 2 पत्ते मांग रहा है')).text).not.toMatch(/स्टॉक में है.*बिल में जोड़ दूं/);
  });
});

describe('a delivery whose name was not caught but whose strength was ("कल 2 लोग 650 के 20 पत्ते आए थे", heard via Sarvam)', () => {
  it('asks which 650 medicine, never repeats "कल" or "2" back as a name', async () => {
    const r = (await say('कल 2 लोग 650 के 20 पत्ते आए थे।')).text;
    expect(r).toMatch(/डोलो 650/);
    expect(r).toMatch(/क्रोसिन 650/);
    expect(r).not.toMatch(/कल लोग|लिस्ट में नहीं/);
  });
  it('the answer "डोलो" carries on to the expiry with 20 strips', async () => {
    await say('कल 2 लोग 650 के 20 पत्ते आए थे।');
    expect((await say('डोलो')).text).toMatch(/एक्सपायरी/);
  });
  it('a name not in the list with no known strength still says it was not found', async () => {
    expect((await say('कल ज़ाइलोफ़्री के 20 पत्ते आए थे')).text).toMatch(/लिस्ट में नहीं/);
  });
});

describe('"we had none" is still a missed sale when the medicine is now in stock', () => {
  it.each(['someone wanted Shelcal 500 but we had none', 'someone just asked for Losar 50 and we didn\'t have it so I lost that sale', 'a customer just asked for thyronorm 50 and we didn\'t have it so he left'])('"%s" is noted as missed', async (line) => {
    const before = store.getState().demand.length;
    await say(line);
    expect(store.getState().demand.length).toBe(before + 1);
  });
});

describe('heard via Sarvam on the real voice path', () => {
  it('"Dolo 650 आ जाए तो बताना।" answers its stock and bills nothing', async () => {
    expect((await say('Dolo 650 आ जाए तो बताना।')).text).toMatch(/77 पत्ते/);
    expect(store.getState().openBill.length).toBe(0);
  });
  it('"ग्राहक चल गया।" (Sarvam\'s spelling) with a bill open offers to cancel it', async () => {
    await say('दो पत्ते डोलो दे दो');
    expect((await say('ग्राहक चल गया।')).text).toMatch(/रद्द/);
  });
});

describe('Sarvam writes amounts with the rupee sign: "₹500" is five hundred rupees', () => {
  it('"उन्होंने ₹500 जमा किए हैं" after asking about Gupta ji is his repayment', async () => {
    await say('गुप्ता जी का कितना उधार बाकी है?');
    expect((await say('उन्होंने ₹500 जमा किए हैं, लिख लो।')).text).toMatch(/गुप्ता जी से ₹500 जमा लिख दूं/);
  });
  it('"शर्मा जी का ₹200 उधार लिख दो" is credit given, not a balance question', async () => {
    expect((await say('शर्मा जी का ₹200 उधार लिख दो')).text).toMatch(/₹200 उधार लिख दूं/);
  });
  it('"₹1,500" and "₹ 500" keep the whole amount', async () => {
    expect((await say('गुप्ता जी ने ₹1,500 जमा किए')).text).toMatch(/₹1,500 जमा लिख दूं/);
    conv.endConversation();
    expect((await say('गुप्ता जी ने ₹ 500 जमा किए')).text).toMatch(/₹500 जमा लिख दूं/);
  });
});

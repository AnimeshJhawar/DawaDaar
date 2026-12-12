// How the counter really talks: misheard English, Hindi and English mixed, wrong pronunciations, and everyday talk
// that is not shop work. [what was said, what the reply must say]. Run by tests/messy-speech.test.ts, listed in
// docs/test-cases.md.
const NOT_SHOP = /which one\?|किस बारे में\?/;

export const MESSY: [string, RegExp][] = [
  // Medicine names said wrong or in words
  ['Dolo six fifty two strip', /Added to the bill: Dolo 650 2 strips/],
  ['pantasid forty two strip', /Pantocid 40 2 strips/],
  ['crossin advance one strip', /^Crocin Advance\?/],
  ['moneter lc 1 patta', /^Montair LC\?/],
  ['monteir LC ek patta dena', /Montair LC 1 strip/],
  ['azitral five hundred hai kya', /Azithral 500: \d+ strips/],
  ['give him 3 pieces of combiflam', /Combiflam 3 tablets/],
  ['dolo kitna stock hai bhai', /Dolo 650: \d+ strips/],
  ['mrp of dolo', /Dolo 650: MRP ₹\d+/],
  ['expiry date of dolo', /earliest expiry/],
  ['order kar do 10 dolo', /10 strips of Dolo 650 to orders/],
  // "Add" says neither bill nor order book: asked, with the quantity kept
  ['Add Electral Powder quantity 50.', /Electral Powder 50 tubes: add to the bill, the order book, or both\?/],
  ['Add Dolo 5 items and Pantocid 40 10', /Dolo 650 5 strips and Pantocid 40 10 strips: add to the bill/],
  // Credit in plain English and Hinglish: the right person, the right direction
  ['Sunita has to pay 500', /Add ₹500 to सुनीता दीदी's credit\?/],
  ['Sunita Didi has also amount due of 500.', /Add ₹500 to सुनीता दीदी's credit\?/],
  ['account me 500 likh do Sunita ke', /Add ₹500 to सुनीता दीदी's credit\?/],
  ["write 500 in Sunita's account", /Add ₹500 to सुनीता दीदी's credit\?/],
  ['add 200 udhaar for Ramesh', /Add ₹200 to रमेश वर्मा's credit\?/],
  ['Ramesh paid 300', /Record ₹300 paid by रमेश वर्मा\?/],
  // Sunita Didi owes nothing in the demo shop, so the question says the ₹200 is more than is due.
  ['Sunita didi paid 200 rupees in cash', /सुनीता दीदी owes only ₹0, this is ₹200 more\. Record ₹200 paid anyway\?/],
  // Sales in mixed words
  ['today sale kitna', /in sales today/],
  ['kal kitne ka maal bika', /in sales yesterday/],
  // What the greeting mentions
  ['Which customer request?', /customer|No new customer requests/i],
  // Not shop work, though a word sounds like one of 1.3 lakh brands: a question back, never a medicine
  ['close the shop at 9', NOT_SHOP],
  ['the rent is 5000', NOT_SHOP],
  ['5 minute ruko', NOT_SHOP],
  ['I will come after 10 minutes', NOT_SHOP],
  ['the delivery boy will come at 5', NOT_SHOP],
  ['due amount 500', NOT_SHOP],
  // A symptom is never answered with a medicine
  ['she wants something for fever 2 strip', /^I don't suggest medicines for symptoms/],
  // Hindi and Hinglish
  ['डोलो के दो पत्ते दे दो', /बिल में जोड़ा: डोलो 650 2 पत्ते/],
  ['सुनीता दीदी का 300 उधार लिख दो', /सुनीता दीदी, ₹300 उधार लिख दूं\?/],
  ['रमेश ने 200 दिए', /रमेश वर्मा.*₹200/],
  ['zincovit ka stock batao', /जिंकोविट/],
];

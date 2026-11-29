// The example lines on Home: tapping one runs it. Each is checked against the rules in tests/examples.test.ts.
export const HOME_EXAMPLES = [
  { hi: 'दो पत्ते डोलो बेचे', en: 'sold 2 strips of Dolo', does: 'bill.add' },
  { hi: 'डोलो के 10 पत्ते आए', en: '10 strips of Dolo came in', does: 'stockin' },
  { hi: 'ज़िंकोविट नहीं है', en: 'no zincovit', does: 'demand' },
  { hi: 'शर्मा जी का दो सौ उधार', en: 'sharma owes two hundred', does: 'udhaar.give' },
] as const;

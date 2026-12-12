# DawaDaar glossary

One word for one thing, in both languages, everywhere: screens, buttons, spoken replies and the activity log.
`tests/glossary.test.ts` fails if a visible English string uses a name from the "Never" column, if DawaDaar speaks
of herself in the masculine, or if a short English label is in Title Case.

| Thing | Hindi | English | Never |
|---|---|---|---|
| Money a customer owes the shop | उधार | Credit (decided 29 Nov; what Khatabook and OkCredit use) | Udhaar in English, Loan, Borrow |
| Money a customer pays back | जमा | Paid | Repayment |
| The list of medicines to buy from a distributor | ऑर्डर बुक / ऑर्डर | Order book / Orders | Purchase order |
| Stock that arrived | माल आया | Stock in | Purchase, Inward |
| A customer asked, the shop did not have it | छूटी बिक्री / मिस | Missed sale | Lost sale, Demand |
| Fewer than the reorder level | कम स्टॉक | Low stock | Short, Running out |
| None left | खत्म | Out of stock | Nil, Zero stock |
| Expires within 60 days | जल्द एक्सपायरी | Expiring in 60 days | Near expiry |
| Who sells to the shop | सप्लायर | Supplier | Vendor, Distributor |
| The assistant | दवादार (she: "सुन रही है", "बोलती हूँ") | DawaDaar | Bot, Assistant |
| The person using the app | आप | You | User |
| Past conversations with DawaDaar, kept to look back on | रजिस्टर | Register | History |

## Style

- English labels and titles are in sentence case: "New bill", "Low stock", "Talk to DawaDaar". Proper names keep their
  capitals (DawaDaar, UPI, WhatsApp).
- Hindi is in Devanagari; English loan words that shop owners say are written in Devanagari in Hindi mode (स्टॉक,
  ऑर्डर, बिल).
- DawaDaar speaks in the feminine in Hindi (the voice is female): "चलाती हूँ", "सुन रही है".
- The page is marked `translate="no"`: the app has its own language switch, and browser translation renamed उधार.

# Demo video (3 minutes or less)

Every line below was run through the app on the demo shop on 29 Nov and gave the reply shown.

## How we make it

1. **You record the screen once**, speaking the commands yourself (QuickTime: File, New Screen Recording, Options,
   Microphone: your Mac's mic; or Loom). DawaDaar's replies come out of the speakers and the mic picks them up, so the
   recording has both voices. Keep the volume medium.
2. **You record the narration separately**: the two short blocks under "Narration" below, as a voice memo on your phone
   or Mac, in a quiet room. About 40 seconds in all.
3. **I edit**: cut the waiting, put the narration at the start and the end, add English captions under every Hindi line
   (for viewers who do not speak Hindi), a title card and an end card with the links, and keep it under 3:00. Send me the
   two files (or their paths on this Mac).

Before recording: open https://dawadaar.up.railway.app in Chrome, **More, Reset demo shop**, choose **हिंदी**, allow
the microphone, close other tabs and notifications. Speak naturally after the beep; it waits until you finish. If a
line is misheard, say "नहीं" and say it again: that is the product working, nothing is saved without a yes.

## Narration

**Opening (over the Home screen, about 15 s):**
"In India most medicine reaches people through a small neighbourhood chemist. When the counter says 'नहीं है', the
patient goes without, and the shop never learns that it happened. DawaDaar is a counter you just talk to, in Hindi,
English or both."

**Closing (over Reports, about 20 s):**
"Everyday lines are understood on the device, instantly and for free; only an unclear line goes to an open AI model,
and it never sees the shop's data. Nothing about money or stock is saved without a yes, and a symptom is never turned
into a medicine. 1,160 automated tests, and in 792 lines of garbled medicine names it never billed the wrong medicine.
DawaDaar is live at dawadaar.up.railway.app."

## Screen recording, in order

| Time | You say | DawaDaar says or does |
|---|---|---|
| 0:15 | Tap **दवादार से बोलिए** (or hold Space) | "नमस्ते Animesh! बताइए, आज मैं आपकी कैसे मदद कर सकता हूँ?" |
| 0:20 | "रमेश वर्मा के नाम बिल बनाओ, दो पत्ते डोलो और एक क्रोसिन" | "क्रोसिन 650 या क्रोसिन एडवांस?" (it never guesses between look-alikes) |
| | "एडवांस वाला" | Opens the Bill in Ramesh Verma's name, rows appear and the new one is marked "अभी"; "बिल में जोड़ा: डोलो 650 2 पत्ते, क्रोसिन एडवांस 1 पत्ता। कुल ₹94। और कुछ? …" |
| | "उधार में" | "कुल ₹94, रमेश वर्मा के खाते में। बिल सेव कर दूं?" |
| | "हाँ" | "बिल सेव हुआ, ₹94।" |
| 0:55 | "क्रोसिन 650 एक पत्ता" | "क्रोसिन 650 नहीं है, मिस नोट किया। डोलो 650 है, वो दे दूं?" (the patient still gets a same-salt medicine) |
| | "हाँ" | "क्रोसिन 650 ऑर्डर में डालूं?" |
| | "हाँ", then "नकद", then "हाँ" | Crocin 650 goes in the order book; the bill is saved |
| 1:20 | "पिछले 7 दिन में कितना धंधा हुआ?" | Opens Reports on 7 days; "यह रिपोर्ट है: पिछले 7 दिन में ₹16,941 की सेल, 76 बिल।" with a chart in the chat |
| | "सबसे ज्यादा मेरा क्या बिकता है?" | "सबसे ज़्यादा बिकती हैं मोंटेयर एलसी, पैंटोसिड 40 और टेल्मा 40।" with a bar chart |
| | Click **–** on the chat, then the expand button | The chat folds into a bar and comes back |
| 1:45 | "डोलो के 10 पत्ते आए" | "एक्सपायरी कब की है?" |
| | "मार्च 2028" | "डोलो 650, 10 पत्ते, एक्सपायरी 03/2028, MRP ₹33। सही है?" |
| | "हाँ" | Opens Stock: "स्टॉक में जोड़ा। अब 84 पत्ते।" |
| 2:05 | "Zincovit कितना है हमारे पास?" | "जिंकोविट स्टॉक में नहीं है।" |
| | "Order book में add करो" | "जिंकोविट ऑर्डर बुक में डालूँ?" (it remembers what you were talking about) |
| | "हाँ", then "बीस पत्ते", then "हाँ" | "जिंकोविट पहले 10 पत्ते, अब 20 पत्ते कर दूं?" then the order is changed |
| 2:25 | "आज का हिसाब", and while it is still answering, say "कितनी उधारी है" | It stops mid-sentence and listens (you can interrupt), then opens Credit: "यह उधार है। कुल … बाकी है, 3 ग्राहकों का।" |
| 2:35 | "शुक्रिया" | "आपका स्वागत है! और कुछ मदद चाहिए?" then say "बस" to end |

Amounts after the first bill depend on what was saved before, so small differences in totals are expected.

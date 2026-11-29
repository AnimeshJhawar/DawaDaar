# Demo script (under 3 minutes)

Every line below was run through the app on the demo shop on 29 Nov, with the live AI, and gave the reply shown.

## Before you record

- **Use your own voice.** The product is "you talk, it works": speak each line yourself, naturally, as you would at a counter. Do not type and do not use a recorded voice.
- **Record screen, your voice and the app's voice together.** Easiest: a laptop in Chrome with a screen recorder that records the microphone (Loom or OBS, both free). The app's spoken replies come out of the speakers and the recording microphone picks them up. Keep the volume medium so the replies are clear.
- **The app's voice is Sarvam's now, not Chrome's**, so Chrome's stuck speech engine no longer matters. If brain's Sarvam key is missing, the browser voice is used; then quit Chrome fully (Cmd+Q) once before recording.
- Open https://dawadaar.up.railway.app, go to **More, Reset demo shop**, allow the microphone once, and choose **हिंदी**.
- Quiet room, mic close. After the beep, speak naturally, Hindi and English mixed; it waits until you finish (about 1.5 s of quiet). After each answer it listens again by itself, so just say the next command. Say "बस" or stay quiet to end; tap the orb to interrupt while it talks.
- If a line is misheard, say "नहीं" and say it again. That is the product working: nothing is saved without a yes.

## Script

| Time | On screen | You say | DawaDaar says or does |
|---|---|---|---|
| 0:00 to 0:15 | Home | (voice-over) "At a busy pharmacy counter nobody has time to type. Every 'नहीं है' is a sale the shop never learns from. DawaDaar is a counter you just talk to." | Point at the Talk button and the three cards. |
| 0:15 to 0:45 | Tap **बोलिए** | "दो पत्ते डोलो, एक क्रोसिन" | "क्रोसिन 650 या क्रोसिन एडवांस?" (it never guesses between look-alikes) |
| | | "दूसरा वाला" | Bill: Dolo 2 strips, Crocin Advance 1, ₹94 |
| | | "नकद", then "हाँ" | "बिल सेव हुआ, ₹94" and offers WhatsApp |
| 0:45 to 1:10 | | "क्रोसिन 650 एक पत्ता" | "क्रोसिन 650 नहीं है, मिस नोट किया। डोलो 650 है, वो दे दूं?" |
| | | "हाँ", then "हाँ" | Dolo on the bill, Crocin 650 in the order book |
| | | "नकद", then "हाँ" | Bill saved |
| 1:10 to 1:30 | | "meftal spas hai kya" | "Meftal-Spas दुकान की लिस्ट में नहीं है। लिस्ट में जोड़कर मिस नोट करूँ?" (it knows 2.4 lakh real Indian medicines) |
| | | "हाँ", then "नहीं" | Added with its real salt, pack and price; the miss is noted |
| 1:30 to 1:50 | | "कौन कौन सी दवा जल्दी खराब होने वाली है" | The AI step: "समझा: क्या एक्सपायर होने वाला है। सही है?" Say "हाँ": the expiring list |
| | | "आज बारिश होगी क्या" | "यह दुकान का काम नहीं लगता..." (turns down what is not shop work) |
| 1:50 to 2:10 | | "राहुल शर्मा को तीन सौ उधार" | "नया ग्राहक राहुल शर्मा, जोड़ दूं?" "हाँ", then "₹300 उधार लिख दूं?" "हाँ" |
| 2:10 to 2:35 | Home: tap **आज का हिसाब सुनिए** | | Reads the day: sales, what was asked for but not in stock, what is expiring, udhaar due. "ऑर्डर लिस्ट भेज दूँ?" Say "हाँ": the WhatsApp message |
| 2:35 to 2:50 | Switch to **English**, tap Talk | "two strips dolo", "cash", "yes", then "take me to stock" | Same flow in English with Hindi words; the Stock screen opens on its own |
| 2:50 to 3:00 | Stock screen (inventory table, signed in as Admin) | (voice-over) "Tap once, talk, done. Rules on the phone, AI only as a backup, and nothing is saved without your yes." | |

## A whole counter visit by voice (checked 29 Nov on the live build)

One customer, said in one breath, then everything by voice:

1. "दो पत्ते डोलो, एक क्रोसिन 650, एक ज़िंकोविट और एक meftal"
   - "meftal" दुकान की लिस्ट में नहीं है। (never silently dropped)
   - क्रोसिन 650 नहीं है, मिस नोट किया। डोलो 650 है, वो दे दूं? "हाँ"
   - क्रोसिन 650 ऑर्डर में डालूं? "हाँ"
   - जिंकोविट नहीं है, मिस नोट किया। बिल: डोलो 650 3 पत्ते, ₹99
2. "शर्मा जी के खाते में", "हाँ": saved on Sharma ji's udhaar
3. "बिल भेज दो": the bill as a WhatsApp message; one tap sends it (browsers only open WhatsApp on a tap)

Also by voice: "तुम क्या क्या कर सकते हो" lists everything it does; "दवा" alone asks which medicine; anything that is not shop work is turned down politely.

## If something goes wrong while recording

- **No voice from the app:** the panel shows "आवाज़ नहीं चल रही"; quit and reopen Chrome.
- **"I didn't understand":** say it again, closer to the mic, or tap the suggested button.
- **The AI step says it did not understand:** the free AI quota is per minute; wait 30 seconds and say it again. Adding the free Gemini backup key (see the README) removes this risk.

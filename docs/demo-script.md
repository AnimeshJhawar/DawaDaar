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

Lead with healthcare access: every "नहीं है" is a patient going without their medicine.

| Time | On screen | You say | DawaDaar says or does |
|---|---|---|---|
| 0:00 to 0:15 | Home | (voice-over) "In India most medicine reaches people through a small chemist. When the counter says 'नहीं है', the patient goes without, and the shop never learns. DawaDaar is a counter you just talk to." | Point at **दवादार से बोलिए**. |
| 0:15 to 0:45 | Tap **दवादार से बोलिए** | "दो पत्ते डोलो, एक क्रोसिन" | "क्रोसिन 650 या क्रोसिन एडवांस?" (it never guesses between look-alikes) |
| | | "दूसरा वाला" | "बिल: डोलो 650 2 पत्ते, क्रोसिन एडवांस 1 पत्ता। कुल ₹94।" with the bill as a table in the chat |
| | | "नकद", then "हाँ" | "बिल सेव हुआ, ₹94।" |
| 0:45 to 1:10 | | "क्रोसिन 650 एक पत्ता" | "क्रोसिन 650 नहीं है, मिस नोट किया। डोलो 650 है, वो दे दूं?" (the patient still gets a same-salt medicine) |
| | | "हाँ", then "हाँ" | Crocin 650 goes in the order book; "बिल: डोलो 650 1 पत्ता। कुल ₹33।" |
| | | "नकद", then "हाँ" | Bill saved |
| 1:10 to 1:35 | | "Zincovit कितना है हमारे पास?" | "जिंकोविट स्टॉक में नहीं है।" |
| | | "Order book में add करो" | "जिंकोविट ऑर्डर बुक में डालूँ?" (it remembers what you were talking about) |
| | | "हाँ", "बीस", "हाँ" | "जिंकोविट पहले 10 पत्ते, अब 20 पत्ते कर दूं?" then "बदल दिया।" |
| 1:35 to 1:55 | | "डोलो कितना बचा है", then "register में डाल दो इसको" | "डोलो 650: ऑर्डर बुक या बिल?" (the AI step: "register" could be either, so it asks) |
| | | "आज बारिश होगी क्या" | "यह दुकान का काम नहीं लगता..." |
| 1:55 to 2:15 | | "meftal spas hai kya" | "Meftal-Spas दुकान की लिस्ट में नहीं है। लिस्ट में जोड़कर मिस नोट करूँ?" (it knows 2.4 lakh real Indian medicines) |
| 2:15 to 2:35 | Home: tap **हिसाब सुनिए** | | Reads the day: sales, what patients asked for and did not get, what is expiring, udhaar due. "ऑर्डर लिस्ट सप्लायर को भेज दूँ?" |
| 2:35 to 2:50 | Switch to **English**, Talk | "two strips dolo", "cash", "yes", then "take me to stock" | "Bill saved, ₹66." Then the Stock screen opens with its colour legend |
| 2:50 to 3:00 | Stock screen | (voice-over) "Rules on the phone, AI only as a backup, and the AI never sees your shop's data. It never prescribes, and nothing is saved without your yes." | |

Every reply above was checked against the current build on 29 Nov (the AI lines with the live brain). The demo shop's numbers change once you have made bills, so reset it first.

## A whole counter visit by voice (checked 29 Nov on the live build)

One customer, said in one breath, then everything by voice:

1. "दो पत्ते डोलो, एक क्रोसिन 650, एक ज़िंकोविट और एक meftal"
   - "meftal" दुकान की लिस्ट में नहीं है। (never silently dropped)
   - क्रोसिन 650 नहीं है, मिस नोट किया। डोलो 650 है, वो दे दूं? "हाँ"
   - क्रोसिन 650 ऑर्डर में डालूं? "हाँ"
   - जिंकोविट नहीं है, मिस नोट किया। बिल: डोलो 650 3 पत्ते, ₹99
2. "शर्मा जी के खाते में", "हाँ": saved on Sharma ji's udhaar
3. "बिल भेज दो": the bill as a WhatsApp message; one tap sends it (browsers only open WhatsApp on a tap)

Also by voice: "तुम और क्या क्या can do?" lists everything it does; "दवा" alone asks which medicine; anything that is not shop work is turned down politely.

## If something goes wrong while recording

- **No voice from the app:** the panel shows "आवाज़ नहीं चल रही"; quit and reopen Chrome.
- **It asks "किस बारे में?":** say it again, closer to the mic, or tap one of the buttons.
- **The AI step asks "किस बारे में?" instead:** the free AI quota is per minute; wait 30 seconds and say it again. The OpenRouter backup models take over when Groq is throttled.

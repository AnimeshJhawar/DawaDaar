// Where the shop's records live and where its actions go. Only what is built is 'live'; a link to the shop's billing
// software is not built and no vendor has been contacted, so it is shown as 'pilot' and never as connected.
type Text = { hi: string; en: string };
export type ConnectorStatus = 'live' | 'off' | 'pilot';
export type Connector = { id: 'book' | 'server' | 'whatsapp' | 'erp'; name: Text; flows: Text; status: ConnectorStatus; selected?: boolean };

export const STATUS_TEXT: Record<ConnectorStatus, Text> = {
  live: { hi: 'चालू', en: 'Live' },
  off: { hi: 'बंद', en: 'Off' },
  pilot: { hi: 'पायलट में', en: 'In the pilot' },
};

/** The list for Settings. `backupOn` is the backup switch: the server feed is live only while it is on. */
export function connectors(backupOn: boolean): Connector[] {
  return [
    {
      id: 'book', status: 'live', selected: true,
      name: { hi: 'DawaDaar की अपनी बही', en: "DawaDaar's own book" },
      flows: { hi: 'स्टॉक, बिल, ऑर्डर और उधार, इसी फ़ोन पर।', en: 'Stock, bills, orders and credit, on this phone.' },
    },
    {
      id: 'server', status: backupOn ? 'live' : 'off',
      name: { hi: 'हर सेव हुआ बदलाव सर्वर पर', en: 'Every saved change to the server' },
      flows: { hi: 'हर बिल, स्टॉक, ऑर्डर और उधार का बदलाव DawaDaar के सर्वर पर जाता है। ऊपर बैकअप के स्विच से चालू या बंद।', en: 'Each bill, stock, order and credit change goes to the DawaDaar server. The backup switch above turns it on or off.' },
    },
    {
      id: 'whatsapp', status: 'live',
      name: { hi: 'हर सप्लायर को WhatsApp पर ऑर्डर', en: 'WhatsApp order to each supplier' },
      flows: { hi: 'ऑर्डर बुक से हर सप्लायर की लिस्ट, आपके WhatsApp से।', en: "Each supplier's list from the order book, sent from your WhatsApp." },
    },
    {
      id: 'erp', status: 'pilot',
      name: { hi: 'अपना बिलिंग सॉफ़्टवेयर जोड़ें: Marg, eVitalRx, Tally, Vyapar', en: 'Connect your billing software: Marg, eVitalRx, Tally, Vyapar' },
      flows: { hi: 'पायलट में आएगा। अभी कुछ जुड़ा नहीं है।', en: 'Coming in the pilot. Nothing is connected yet.' },
    },
  ];
}

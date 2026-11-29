// What the Space key does on a computer, said once and used everywhere (see spaceTalk.ts for the behaviour).
export const SPACE_HELP = [
  { keys: 'Hold', hi: 'दबाए रखें: बोलिए, छोड़ते ही भेज दूँगा', en: 'to talk; let go to send' },
  { keys: 'Tap twice', hi: 'दो बार: हाथ खाली, मैं सुनता रहूँगा', en: 'to keep listening, hands free' },
  { keys: 'Tap once', hi: 'एक बार: बात बंद', en: 'to stop' },
] as const;

export const SPACE_SHORT = { hi: 'Space दबाए रखें, या दो बार दबाएं', en: 'Hold Space, or tap it twice' } as const;

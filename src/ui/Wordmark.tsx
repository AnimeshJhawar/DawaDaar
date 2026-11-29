/** The name in the flag's colours: दवा (medicine) in green, दार in saffron. */
export function Wordmark({ lang, className = '' }: { lang: 'hi' | 'en'; className?: string }) {
  const [a, b] = lang === 'hi' ? ['दवा', 'दार'] : ['Dawa', 'Daar'];
  return <span className={`font-bold ${className}`}><span className="text-green">{a}</span><span className="text-saffron-text">{b}</span></span>;
}

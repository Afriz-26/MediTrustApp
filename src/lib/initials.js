// Initials for the round avatar next to a person's name.
// "Shaik Afriz" -> "SA", "Afriz User" -> "AU", "Afriz" -> "A", "Dr. Ravi Kumar" -> "RK".
// If there is no name yet, the first letter of the email is used, and "U" only as a last resort.

const TITLES = new Set(['dr', 'mr', 'mrs', 'ms', 'mx', 'prof', 'sri', 'shri', 'smt']);

// First visible letter of a word. Works for Telugu, Hindi and Tamil too (a letter with its vowel sign counts as one).
function firstLetter(word) {
  if (!word) return '';
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const first = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word)[Symbol.iterator]().next();
      if (!first.done) return first.value.segment;
    }
  } catch (_) { /* fall through */ }
  return Array.from(word)[0] || '';
}

export function getInitials(name, email, fallback = 'U') {
  const words = String(name || '')
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((w) => w && !TITLES.has(w.toLowerCase()));

  if (words.length >= 2) return (firstLetter(words[0]) + firstLetter(words[words.length - 1])).toLocaleUpperCase();
  if (words.length === 1) return firstLetter(words[0]).toLocaleUpperCase();

  const local = String(email || '').split('@')[0].replace(/^[^\p{L}]+/u, '');
  if (local) return firstLetter(local).toLocaleUpperCase();
  return fallback;
}

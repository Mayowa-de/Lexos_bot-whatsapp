/** Hand-picked KJV references by topic, so "a verse about hope" needs no search. Every reference is checked by a test. */
export const verseTopics: Record<string, string[]> = {
  hope: ['Jeremiah 29:11', 'Romans 15:13'],
  love: ['1 Corinthians 13:4-7', 'John 3:16'],
  faith: ['Hebrews 11:1', 'Mark 11:24'],
  peace: ['John 14:27', 'Philippians 4:7'],
  strength: ['Isaiah 41:10', 'Philippians 4:13'],
  fear: ['2 Timothy 1:7', 'Psalm 56:3'],
  forgiveness: ['1 John 1:9', 'Ephesians 4:32'],
  wisdom: ['James 1:5', 'Proverbs 3:5-6'],
  joy: ['Psalm 16:11', 'Nehemiah 8:10'],
  prayer: ['Philippians 4:6', 'Matthew 7:7'],
  comfort: ['Psalm 23:1-4', 'Matthew 11:28'],
  trust: ['Proverbs 3:5-6', 'Psalm 37:5'],
  thanks: ['1 Thessalonians 5:18', 'Psalm 107:1'],
}

export const christmasVerses = ['Luke 2:10-11', 'Isaiah 9:6', 'Matthew 1:23']

const synonyms: Record<string, string> = {
  hopeful: 'hope', encourage: 'strength', encouragement: 'strength', courage: 'strength', strong: 'strength',
  afraid: 'fear', anxious: 'peace', anxiety: 'peace', worry: 'peace', calm: 'peace', happy: 'joy',
  forgive: 'forgiveness', grateful: 'thanks', thankful: 'thanks', gratitude: 'thanks', pray: 'prayer',
  trusting: 'trust', comforted: 'comfort', sad: 'comfort',
}

export function pickVerse(text: string, random: () => number = Math.random): string {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? []
  for (const word of words) {
    const topic = verseTopics[word] ? word : synonyms[word]
    const refs = topic ? verseTopics[topic] : undefined
    if (refs) return refs[Math.floor(random() * refs.length)]!
  }
  const all = Object.values(verseTopics).flat()
  return all[Math.floor(random() * all.length)]!
}

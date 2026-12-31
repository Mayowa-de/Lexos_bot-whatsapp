export type Occasion = 'birthday' | 'christmas' | 'win'

export const roastTemplates: Record<Occasion, string[]> = {
  birthday: [
    'Happy birthday {name}! 🎂 Another year older, and still somehow the same level of wise. Enjoy your day!',
    '🎉 {name}, you are not getting older, you are just upgrading to a version with more candles. Happy birthday!',
    'Happy birthday {name}! 🥳 May your year be full of blessings and may your jollof never run out.',
  ],
  christmas: [
    '🎄 Merry Christmas {name}! Santa checked the list. You are on it, but only just. 😄',
    'Merry Christmas {name}! 🎅 May your jollof be plenty, your data never finish, and your relatives ask fewer questions.',
    '🎁 {name}, Christmas is here. Eat well, rest well, and do not forget who sent you this message. Merry Christmas!',
  ],
  win: [
    'Big win for {name}! 🔥 We were worried for a second, but you came through. Congratulations!',
    '👏 {name} won?! Even the group is shocked, and we are proud. Well done!',
    'Congratulations {name}! 🏆 Remember us small people when you are famous.',
  ],
}

const OCCASIONS: [RegExp, Occasion][] = [
  [/\b(?:birthday|bday|born\s*day)\b/i, 'birthday'],
  [/\b(?:christmas|xmas)\b/i, 'christmas'],
  [/\b(?:win|won|victory|congrats|congratulations|promotion|graduat\w*)\b/i, 'win'],
]

export type RoastRequest = { occasion?: Occasion | undefined; target?: string | undefined }

/**
 * Reads "!roast @Tunde birthday" or "Lexos roast Tunde for his win".
 * `mentioned` holds the real mentioned ids from WhatsApp; the first one is the target.
 */
export function parseRoast(args: string, mentioned: string[]): RoastRequest {
  // Everything after the word "roast"/"hype" (works for "!roast ..." and "Lexos roast ...").
  const body = args.replace(/^[\s\S]*?\b(?:roast|hype)\b/i, ' ')
  const occasion = OCCASIONS.find(([pattern]) => pattern.test(body))?.[1]
  if (mentioned.length) return { occasion, target: mentioned[0] }
  const withoutOccasion = OCCASIONS.reduce((rest, [pattern]) => rest.replace(new RegExp(pattern.source, 'gi'), ' '), body)
  const name = withoutOccasion
    .replace(/\b(?:for|his|her|their|the|it'?s|its|is|on|my|friend|a)\b/gi, ' ')
    .replace(/@/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return { occasion, target: name || undefined }
}

export function buildRoast(name: string, occasion?: Occasion, random: () => number = Math.random): string {
  const kinds = Object.keys(roastTemplates) as Occasion[]
  const kind = occasion ?? kinds[Math.floor(random() * kinds.length)]!
  const list = roastTemplates[kind]
  return list[Math.floor(random() * list.length)]!.replaceAll('{name}', name)
}

export function christmasGreeting(name: string, random: () => number = Math.random): string {
  const greetings = [
    `🎄 *Merry Christmas, ${name}!* May the joy of this season fill your home, your heart and your table.`,
    `🎅 *Merry Christmas, ${name}!* Wishing you peace, good health and plenty of reasons to smile.`,
    `🎁 *Merry Christmas, ${name}!* May every good thing you prayed for this year find you.`,
  ]
  return greetings[Math.floor(random() * greetings.length)]!
}

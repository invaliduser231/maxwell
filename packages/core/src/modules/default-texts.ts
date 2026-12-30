import type { Language } from './general.js';

type Variants = Record<Language, string>;

const texts: Variants[] = [
  {
    en: 'Welcome to **{server}**, {user}.',
    de: 'Willkommen auf **{server}**, {user}.',
    es: 'Te damos la bienvenida a **{server}**, {user}.',
  },
  { en: 'Welcome, {name}', de: 'Willkommen, {name}', es: 'Hola, {name}' },
  { en: 'Member #{count}', de: 'Mitglied #{count}', es: 'Miembro #{count}' },
  {
    en: 'Welcome to **{server}**. Have a look around and say hi.',
    de: 'Willkommen auf **{server}**. Schau dich um und sag Hallo.',
    es: 'Te damos la bienvenida a **{server}**. Echa un vistazo y saluda.',
  },
  {
    en: '**{name}** left. {count} members now.',
    de: '**{name}** ist gegangen. Jetzt {count} Mitglieder.',
    es: '**{name}** se ha ido. Ahora somos {count} miembros.',
  },
  { en: 'Goodbye, {name}', de: 'Mach es gut, {name}', es: 'Adiós, {name}' },
  { en: '{count} members now', de: 'Jetzt {count} Mitglieder', es: 'Ahora {count} miembros' },
  { en: 'Rules', de: 'Regeln', es: 'Normas' },
  {
    en: '1. Be kind.\n2. No spam or ads.\n3. Keep it on topic.',
    de: '1. Seid nett zueinander.\n2. Kein Spam und keine Werbung.\n3. Bleibt beim Thema.',
    es: '1. Sé amable.\n2. Nada de spam ni publicidad.\n3. No te salgas del tema.',
  },
  {
    en: '**{name}** is now level {level}.',
    de: '**{name}** ist jetzt Level {level}.',
    es: '**{name}** ahora está en el nivel {level}.',
  },
  {
    en: '**{name}** is now level {level} and gets **{role}**.',
    de: '**{name}** ist jetzt Level {level} und bekommt **{role}**.',
    es: '**{name}** ahora está en el nivel {level} y recibe **{role}**.',
  },
  {
    en: 'Happy birthday, {user}!',
    de: 'Alles Gute zum Geburtstag, {user}!',
    es: '¡Feliz cumpleaños, {user}!',
  },
  {
    en: 'You were {action} in **{server}**.\nReason: {reason}\n-# Questions go to the server staff, not to me.',
    de: 'Du wurdest in **{server}** {action}.\nGrund: {reason}\n-# Fragen gehen an das Team der Community, nicht an mich.',
    es: 'Te {action} en **{server}**.\nMotivo: {reason}\n-# Las preguntas van al equipo de la comunidad, no a mí.',
  },
  {
    en: 'Advertising without permission',
    de: 'Werbung ohne Erlaubnis',
    es: 'Publicidad sin permiso',
  },
  { en: 'NSFW content', de: 'NSFW-Inhalte', es: 'Contenido NSFW' },
  {
    en: 'Insulting or harassing other members',
    de: 'Beleidigung oder Belästigung anderer Mitglieder',
    es: 'Insultar o acosar a otros miembros',
  },
  { en: "{name}'s room", de: 'Raum von {name}', es: 'Sala de {name}' },
  { en: 'Standard pack', de: 'Standardpaket', es: 'Sobre estándar' },
  { en: 'Common', de: 'Gewöhnlich', es: 'Común' },
  { en: 'Uncommon', de: 'Ungewöhnlich', es: 'Poco común' },
  { en: 'Rare', de: 'Selten', es: 'Rara' },
  { en: 'Epic', de: 'Episch', es: 'Épica' },
  { en: 'Legendary', de: 'Legendär', es: 'Legendaria' },
];

const paths: Record<string, string[]> = {
  welcome: [
    'join.message',
    'join.cardTitle',
    'join.cardSubtitle',
    'join.design.elements.*.content',
    'dm.message',
    'leave.message',
    'leave.cardTitle',
    'leave.cardSubtitle',
    'leave.design.elements.*.content',
    'rules.title',
    'rules.content',
  ],
  levels: ['message', 'rewardMessage'],
  birthdays: ['message'],
  moderation: ['dmTemplate', 'reasonTemplates.*.text'],
  voice: ['lobbies.*.nameTemplate'],
  collection: ['tiers.*.name', 'packs.*.name'],
};

const byText = new Map(texts.flatMap((entry) => Object.values(entry).map((text) => [text, entry])));

export function hasDefaultTexts(module: string): boolean {
  return module in paths;
}

export function defaultText(text: string, language: Language): string {
  return byText.get(text)?.[language] ?? text;
}

function apply(node: unknown, path: readonly string[], language: Language): unknown {
  const [head, ...rest] = path;
  if (head === undefined) return typeof node === 'string' ? defaultText(node, language) : node;
  if (head === '*') {
    return Array.isArray(node) ? node.map((entry) => apply(entry, rest, language)) : node;
  }
  if (!node || typeof node !== 'object' || !(head in node)) return node;
  const record = node as Record<string, unknown>;
  return { ...record, [head]: apply(record[head], rest, language) };
}

export function localizeConfig<T>(module: string, config: T, language: Language): T {
  return (paths[module] ?? []).reduce<unknown>(
    (current, path) => apply(current, path.split('.'), language),
    config,
  ) as T;
}

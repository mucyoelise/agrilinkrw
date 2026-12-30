import i18n from '.'

/**
 * Kinyarwanda for names the API sends in English: the shared crop and animal lists, provinces and
 * the start of record labels ("Cattle #015"). Names people typed themselves have no entry here
 * and stay as they are. Draft: needs review by a fluent speaker, like locales/rw.json.
 */
const NAMES: Record<string, string> = {
  Maize: 'Ibigori',
  Rice: 'Umuceri',
  Sorghum: 'Amasaka',
  Wheat: 'Ingano',
  Beans: 'Ibishyimbo',
  'Climbing beans': "Ibishyimbo by'imishingiriro",
  Soybean: 'Soya',
  Groundnut: 'Ubunyobwa',
  Peas: 'Amashaza',
  'Irish potato': 'Ibirayi',
  'Sweet potato': 'Ibijumba',
  Cassava: 'Imyumbati',
  Yam: 'Ibikoro',
  'Banana (cooking)': 'Ibitoki (inyamunyo)',
  'Banana (dessert)': 'Imineke',
  Avocado: 'Avoka',
  Pineapple: 'Inanasi',
  'Passion fruit': 'Marakuja',
  'Tree tomato': 'Ibinyomoro',
  Mango: 'Imyembe',
  Tomato: 'Inyanya',
  Cabbage: 'Amashu',
  Onion: 'Ibitunguru',
  Carrot: 'Karoti',
  'Amaranth (dodo)': 'Dodo',
  Eggplant: 'Intoryi',
  'Sweet pepper': 'Puwavuro',
  'Chili pepper': 'Urusenda',
  'French beans': 'Imiteja',
  Coffee: 'Ikawa',
  Tea: 'Icyayi',
  Pyrethrum: 'Ibireti',
  'Napier grass': 'Urubingo',
  Cattle: 'Inka',
  Goat: 'Ihene',
  Sheep: 'Intama',
  Pig: 'Ingurube',
  Chicken: 'Inkoko',
  Duck: 'Imbata',
  Turkey: 'Dendo',
  Rabbit: 'Inkwavu',
  Fish: 'Amafi',
  'Kigali City': 'Umujyi wa Kigali',
  'Northern Province': "Intara y'Amajyaruguru",
  'Southern Province': "Intara y'Amajyepfo",
  'Eastern Province': "Intara y'Iburasirazuba",
  'Western Province': "Intara y'Iburengerazuba",
  order: 'icyatumijwe',
  'transport request': "ubusabe bw'ubwikorezi",
}
const LONGEST_FIRST = Object.keys(NAMES).sort((a, b) => b.length - a.length)

/** A crop, animal or province name in the current language. */
export function serverName(name: string): string {
  return i18n.language === 'rw' && Object.hasOwn(NAMES, name) ? NAMES[name] : name
}

/** A label that starts with such a name: "Maize (ZM 607) · Plot 1", "Cattle #015". */
export function serverLabel(label: string): string {
  if (i18n.language !== 'rw') return label
  const name = LONGEST_FIRST.find(
    (n) => label === n || [' (', ' #', ' · '].some((next) => label.startsWith(n + next)),
  )
  return name ? NAMES[name] + label.slice(name.length) : label
}

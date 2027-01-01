export const FUZZY_ENABLED = true;
export const FUZZY_MIN_LEN = 5;
export const FUZZY_NAME_MIN_LEN = 4;
export const FUZZY_MAX_WINDOW = 3;
export const FUZZY_CONFUSABLES = true;
export const FUZZY_LABEL_PREFIXES = [
  "name",
  "extra-name",
  "ssn",
  "edipi",
  "addr-street",
  "addr-city",
] as const;

export const MAX_WINDOW = 6;
export const MIN_KEY_CHARS = 5;
export const MIN_NAME_CHARS = 4;

export const GENERIC_PHONE = true;
export const GENERIC_PHONE_BARE10 = true;
export const GENERIC_ZIP = true;

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const STREET_EQUIV: Array<[string, string]> = [
  ["st", "street"],
  ["rd", "road"],
  ["ave", "avenue"],
  ["dr", "drive"],
  ["ln", "lane"],
  ["blvd", "boulevard"],
  ["ct", "court"],
  ["cir", "circle"],
  ["pl", "place"],
  ["ter", "terrace"],
  ["pkwy", "parkway"],
  ["hwy", "highway"],
  ["apt", "apartment"],
  ["ste", "suite"],
  ["n", "north"],
  ["s", "south"],
  ["e", "east"],
  ["w", "west"],
  ["ne", "northeast"],
  ["nw", "northwest"],
  ["se", "southeast"],
  ["sw", "southwest"],
];

export const COMMON_WORD_NAMES = new Set([
  "gray", "grey", "brown", "white", "black", "green", "young", "long",
  "short", "small", "best", "rich", "moody", "chest", "mole", "back",
  "bone", "cross", "hall", "hill", "wood", "stone", "park", "bell",
  "drew", "will", "may", "june", "april", "mark", "rose", "lily", "iris",
  "colon", "sharp", "strong", "tender", "gross", "flat", "plain", "case",
  "ford", "fields", "field", "waters", "rivers", "banks", "price", "cost",
  "days", "weeks", "bill", "art", "dean", "major", "minor", "senior",
]);

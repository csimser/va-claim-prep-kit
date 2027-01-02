export const F_LAST = "Testerman";
export const F_FIRST = "Quinlan";
export const F_MIDDLE = "Beauregard";
export const F_DOB = "06/07/1985";
export const F_SSN = "123-45-6789";
export const F_EDIPI = "9876543210";
export const F_FMP = "20";
export const F_STREET = "742 Evergreen Ter";
export const F_CITY = "Shelbyville";
export const F_STATE = "OR";
export const F_ZIP = "97477";

export const FILLER = [
  "Patient reports 6 out of 10 low back pain, worse with prolonged sitting.",
  "Metformin 500 mg PO BID. Lisinopril 10 mg daily. Ibuprofen 800 mg PRN.",
  "Vitals: BP 128/82, HR 72, RR 16, SpO2 98% on room air, temp 98.6 F.",
  "Range of motion: flexion 60 degrees, extension 15 degrees, no crepitus.",
  "Follow up in 6 weeks. Return precautions discussed and understood.",
  "Encounter 03/14/2026. Provider: staff physician, outpatient clinic 4.",
];

export const EMAIL_FILLER = [
  "Ask the front desk at the clinic.",
  "The form version is 2.0 and stays current.",
  "Write the word email on the cover sheet.",
  "Meet at noon near the lab.",
];

export type CaseRow = [string, string, string, string];

export function buildCases(): CaseRow[] {
  const y = 1985;
  const m = 6;
  const d = 7;
  const monA = "Jun";
  const monF = "June";
  const cases: CaseRow[] = [];
  const add = (group: string, desc: string, payload: string, secret?: string) => {
    cases.push([group, desc, payload, secret ?? payload]);
  };

  const dobForms: Array<[string, string]> = [
    ["MM/DD/YYYY", `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}/${y}`],
    ["M/D/YYYY", `${m}/${d}/${y}`],
    ["MM-DD-YYYY", `${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}-${y}`],
    ["M-D-YYYY", `${m}-${d}-${y}`],
    ["MM.DD.YYYY", `${String(m).padStart(2, "0")}.${String(d).padStart(2, "0")}.${y}`],
    ["YYYYMMDD", `${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}`],
    ["YYYY-MM-DD", `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`],
    ["DD Mon YYYY", `${String(d).padStart(2, "0")} ${monA} ${y}`],
    ["DD Mon YYYY low", `${String(d).padStart(2, "0")} ${monA.toLowerCase()} ${y}`],
    ["DD MON YYYY up", `${String(d).padStart(2, "0")} ${monA.toUpperCase()} ${y}`],
    ["DD Month YYYY", `${String(d).padStart(2, "0")} ${monF} ${y}`],
    ["Mon DD, YYYY", `${monA} ${String(d).padStart(2, "0")}, ${y}`],
    ["Month DD, YYYY", `${monF} ${d}, ${y}`],
    ["MONTH DD, YYYY", `${monF.toUpperCase()} ${d}, ${y}`],
    ["DDMMMYYYY", `${String(d).padStart(2, "0")}${monA.toUpperCase()}${y}`],
    ["DDMonYYYY", `${String(d).padStart(2, "0")}${monA}${y}`],
    ["MMDDYYYY fused", `${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}${y}`],
    ["MM/DD/YY", `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}/${String(y).slice(2)}`],
  ];
  for (const [name, s] of dobForms) add("DOB", name, `Date of Birth: ${s}`, s);

  const ssnD = F_SSN;
  const ssnP = F_SSN.replace(/-/g, "");
  for (const [base, tag] of [
    [ssnD, "SSN dashed"],
    [ssnP, "SSN plain"],
  ] as Array<[string, string]>) {
    add("SSN", `${tag} bare`, `SSN: ${base}`, base);
    for (const [sep, sepname] of [
      [" ", "space"],
      ["/", "slash"],
      ["-", "dash"],
      ["", "none"],
    ] as Array<[string, string]>) {
      add("FMP-trail", `${tag} + FMP trailing (${sepname})`, `SSN/FMP: ${base}${sep}${F_FMP}`, `${base}${sep}${F_FMP}`);
      add("FMP-lead", `${tag} + FMP leading (${sepname})`, `FMP/SSN: ${F_FMP}${sep}${base}`, `${F_FMP}${sep}${base}`);
    }
  }

  add("EDIPI", "DOD ID bare", `DOD ID: ${F_EDIPI}`, F_EDIPI);
  for (const [sep, sepname] of [
    [" ", "space"],
    ["/", "slash"],
    ["-", "dash"],
    ["", "none"],
  ] as Array<[string, string]>) {
    add("FMP-trail", `EDIPI + FMP trailing (${sepname})`, `EDIPI: ${F_EDIPI}${sep}${F_FMP}`, `${F_EDIPI}${sep}${F_FMP}`);
    add("FMP-lead", `EDIPI + FMP leading (${sepname})`, `EDIPI: ${F_FMP}${sep}${F_EDIPI}`, `${F_FMP}${sep}${F_EDIPI}`);
  }

  const labelled: Array<[string, string]> = [
    ["SPONSOR SSN spaced", `SPONSOR SSN ${ssnD}`],
    ["SPONSOR SSN undashed", `SPONSOR SSN ${ssnP}`],
    ["SPONSOR/SSN: fused", `SPONSOR/SSN:${ssnP}`],
    ["SPONSOR/SSN: fused dash", `SPONSOR/SSN:${ssnD}`],
    ["SPONSORS SSN", `SPONSORS SSN ${ssnD}`],
    ["SSN: fused", `SSN:${ssnP}`],
    ["SSAN spaced", `SSAN ${ssnD}`],
    ["SSAN fused", `SSAN${ssnP}`],
    ["SPONSOR SSAN", `SPONSOR SSAN ${ssnD}`],
    ["SVC SSN", `SVC SSN ${ssnD}`],
    ["SVC SSN fused undashed", `SVC SSN${ssnP}`],
    ["lowercase sponsor ssn", `sponsor ssn ${ssnD}`],
  ];
  for (const [name, s] of labelled) add("SSN-label", name, `Record header -- ${s} -- filed 2019.`, s);

  for (const [name, s] of [
    ["SPONSOR SSN + FMP trail", `SPONSOR SSN ${ssnP} ${F_FMP}`],
    ["SPONSOR/SSN: FMP fused", `SPONSOR/SSN:${ssnP}${F_FMP}`],
    ["SSAN + FMP lead fused", `SSAN ${F_FMP}${ssnP}`],
    ["SPONSOR SSN/FMP dashed", `SPONSOR SSN ${ssnD}/${F_FMP}`],
    ["SSN: FMP lead slash", `SSN:${F_FMP}/${ssnD}`],
  ] as Array<[string, string]>) {
    add("SSN-label-FMP", name, `Header ${s} end.`, s);
  }

  add("EDIPI-label", "DOD ID fused label", `DODID:${F_EDIPI}`, `DODID:${F_EDIPI}`);
  add("EDIPI-label", "EDIPI fused + FMP", `EDIPI:${F_EDIPI}${F_FMP}`, `EDIPI:${F_EDIPI}${F_FMP}`);

  const phones: Array<[string, string]> = [
    ["(XXX) XXX-XXXX", "(555) 123-4567"],
    ["(XXX)XXX-XXXX", "(555)123-4567"],
    ["XXX-XXX-XXXX", "555-123-4567"],
    ["XXX.XXX.XXXX", "555.123.4567"],
    ["XXXXXXXXXX", "5551234567"],
    ["+1 XXX-XXX-XXXX", "+1 555-123-4567"],
    ["+1XXXXXXXXXX", "+15551234567"],
    ["+1 (XXX) XXX-XXXX", "+1 (555) 123-4567"],
    ["DSN XXX-XXXX", "DSN 312-4567"],
    ["DSN XXX-XXX-XXXX", "DSN 312-555-4567"],
  ];
  for (const [name, s] of phones) add("Phone", name, `Contact number ${s} for scheduling.`, s);

  add("Address", "street as entered", `Home address: ${F_STREET}`, F_STREET);
  add("Address", "street expanded suffix", "Home address: 742 Evergreen Terrace", "742 Evergreen Terrace");
  add("Address", "street lowercase", `home address: ${F_STREET.toLowerCase()}`, F_STREET.toLowerCase());
  add("Address", "city", `City of residence: ${F_CITY}`, F_CITY);
  add("Address", "city uppercase", `CITY: ${F_CITY.toUpperCase()}`, F_CITY.toUpperCase());
  add("Address", "city, state zip", `${F_CITY}, ${F_STATE} ${F_ZIP}`, `${F_CITY}, ${F_STATE} ${F_ZIP}`);
  add("Address", "zip alone", `ZIP ${F_ZIP}`, F_ZIP);
  add("Address", "zip+4 generic", "Mail code 04103-1234", "04103-1234");
  add("Address", "unrelated ZIP (generic pattern)", "Lot number 88214 on the specimen label.", "88214");
  add("Address", "full one line", `${F_STREET}, ${F_CITY}, ${F_STATE} ${F_ZIP}`, `${F_STREET}, ${F_CITY}, ${F_STATE} ${F_ZIP}`);

  add("Name", "last name standalone", `Mr. ${F_LAST} was seen today.`, F_LAST);
  add("Name", "last name uppercase", `PT: ${F_LAST.toUpperCase()}`, F_LAST.toUpperCase());
  add("Name", "last name with comma", `${F_LAST}, presenting complaint:`, F_LAST);
  add("Name", "first name standalone", `${F_FIRST} tolerated the procedure well.`, F_FIRST);
  add("Name", "Last, First", `Patient: ${F_LAST}, ${F_FIRST}`, `${F_LAST}, ${F_FIRST}`);
  add("Name", "First Last", `Patient: ${F_FIRST} ${F_LAST}`, `${F_FIRST} ${F_LAST}`);
  add("Name", "Last, First Middle", `${F_LAST}, ${F_FIRST} ${F_MIDDLE}`, `${F_LAST}, ${F_FIRST} ${F_MIDDLE}`);
  add("Name", "First M Last", `${F_FIRST} ${F_MIDDLE[0]}. ${F_LAST}`, `${F_FIRST} ${F_MIDDLE[0]}. ${F_LAST}`);
  add("Name", "LAST,FIRST no space", `${F_LAST.toUpperCase()},${F_FIRST.toUpperCase()}`, `${F_LAST.toUpperCase()},${F_FIRST.toUpperCase()}`);

  add("Fuzzy", "last name, rn->m style misread", "Mr. Tesferman was seen.", "Tesferman");
  add("Fuzzy", "last name, dropped char", "Mr. Testerrnan reports pain.", "Testerrnan");
  add("Fuzzy", "first name, one substitution", "Quinlon tolerated it well.", "Quinlon");
  add("Fuzzy", "SSN digit misread", "SSN: 123-45-6788", "123-45-6788");
  add("Fuzzy", "SSN S-for-5 misread", "SSN: 123-4S-6789", "123-4S-6789");
  add("Fuzzy", "EDIPI extra digit", "DOD ID: 98765432100", "98765432100");

  const emails: Array<[string, string]> = [
    ["firstlast", `${F_FIRST.toLowerCase()}${F_LAST.toLowerCase()}@example.com`],
    ["first.last", `${F_FIRST.toLowerCase()}.${F_LAST.toLowerCase()}@example.com`],
    ["flast", `${F_FIRST[0].toLowerCase()}${F_LAST.toLowerCase()}@example.com`],
    ["first_last year", `${F_FIRST.toLowerCase()}_${F_LAST.toLowerCase()}2006@example.com`],
    ["spaces around at and dots", `${F_FIRST.toLowerCase()} . ${F_LAST.toLowerCase()} @ example . com`],
    ["at word", `${F_FIRST.toLowerCase()}.${F_LAST.toLowerCase()} (at) example.com`],
    ["split after at sign", `${F_FIRST.toLowerCase()}.${F_LAST.toLowerCase()}@ example.com`],
  ];
  for (const [name, secret] of emails) add("Email", name, `Email ${secret} for records.`, secret);

  add("Username", "initial plus last", `Portal login ${F_FIRST[0].toLowerCase()}${F_LAST.toLowerCase()} was reset.`, `${F_FIRST[0].toLowerCase()}${F_LAST.toLowerCase()}`);
  add("Username", "first and last fused", `Username ${F_FIRST.toLowerCase()}${F_LAST.toLowerCase()} is active.`, `${F_FIRST.toLowerCase()}${F_LAST.toLowerCase()}`);
  add("Username", "last name with year", `Account ${F_LAST.toLowerCase()}_2006 needs review.`, `${F_LAST.toLowerCase()}_2006`);

  return cases;
}

export const FIXTURE_IDENTITY = {
  last: F_LAST,
  first: F_FIRST,
  middle: F_MIDDLE,
  dob: F_DOB,
  ssn: F_SSN,
  edipi: F_EDIPI,
  street: F_STREET,
  city: F_CITY,
  state: F_STATE,
  zip: F_ZIP,
};

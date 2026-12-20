// English names for the world of Frontlinje, shared by gen-world.mjs and rename-world-en.mjs.
// One table: the ISO code of every atlas country, the countries without one, and the few names
// that are shortened so they stay plain ("DR Congo", not "Congo - Kinshasa").

// ISO 3166 numeric -> alpha-2
export const ALPHA2 = Object.fromEntries('242FJ 834TZ 732EH 124CA 840US 398KZ 860UZ 598PG 360ID 032AR 152CL 180CD 706SO 404KE 729SD 148TD 332HT 214DO 643RU 044BS 238FK 578NO 304GL 626TL 710ZA 426LS 484MX 858UY 076BR 068BO 604PE 170CO 591PA 188CR 558NI 340HN 222SV 320GT 084BZ 862VE 328GY 740SR 250FR 218EC 630PR 388JM 192CU 716ZW 072BW 516NA 686SN 466ML 478MR 204BJ 562NE 566NG 120CM 768TG 288GH 384CI 324GN 624GW 430LR 694SL 854BF 140CF 178CG 266GA 226GQ 894ZM 454MW 508MZ 748SZ 024AO 108BI 376IL 422LB 450MG 275PS 270GM 788TN 012DZ 400JO 784AE 634QA 414KW 368IQ 512OM 548VU 116KH 764TH 418LA 104MM 704VN 408KP 410KR 496MN 356IN 050BD 064BT 524NP 586PK 004AF 762TJ 417KG 795TM 364IR 760SY 051AM 752SE 112BY 804UA 616PL 040AT 348HU 498MD 642RO 440LT 428LV 233EE 276DE 100BG 300GR 792TR 008AL 191HR 756CH 442LU 056BE 528NL 620PT 724ES 372IE 540NC 090SB 554NZ 036AU 144LK 156CN 158TW 380IT 208DK 826GB 352IS 031AZ 268GE 608PH 458MY 096BN 705SI 246FI 703SK 203CZ 232ER 392JP 600PY 887YE 682SA 196CY 504MA 818EG 434LY 231ET 262DJ 800UG 646RW 070BA 807MK 688RS 499ME 780TT 728SS'.split(' ').map((t) => [t.slice(0, 3), t.slice(3)]));

// atlas countries that have no ISO code
export const NO_ISO = { Kosovo: 'Kosovo', 'N. Cyprus': 'Northern Cyprus', Somaliland: 'Somaliland', Palestine: 'Palestine', Myanmar: 'Myanmar' };

// Intl's English name where it is long or has punctuation, by alpha-2
export const OVERRIDES = {
  US: 'USA', CD: 'DR Congo', CG: 'Congo', MM: 'Myanmar', PS: 'Palestine', CI: 'Ivory Coast', TR: 'Turkey',
  TL: 'Timor-Leste', BA: 'Bosnia and Herzegovina', TT: 'Trinidad and Tobago',
};

const en = new Intl.DisplayNames(['en'], { type: 'region' });

/** English nation name for an atlas country: code is the ISO numeric id (or the atlas name when it has none) */
export function englishNationName(code) {
  if (NO_ISO[code]) return NO_ISO[code];
  const a2 = ALPHA2[code];
  if (!a2) throw new Error('no ISO code for ' + code);
  return OVERRIDES[a2] ?? en.of(a2);
}

// compass words for provinces, counter-clockwise from east as atan2(-dy, dx) runs on a map whose y grows downward
export const DIRS = ['East', 'Northeast', 'North', 'Northwest', 'West', 'Southwest', 'South', 'Southeast'];
export const CENTRAL = 'Central';
// the Swedish words the old names used, mapped to the English ones
export const SWEDISH_DIRS = {
  Östra: 'East', Nordöstra: 'Northeast', Norra: 'North', Nordvästra: 'Northwest', Västra: 'West',
  Sydvästra: 'Southwest', Södra: 'South', Sydöstra: 'Southeast', Centrala: 'Central',
};

// the adjective form a direction takes in front of a nation whose own name starts with that word
// ("Southern South Africa", not "South South Africa")
export const ADJECTIVE = { East: 'Eastern', West: 'Western', North: 'Northern', South: 'Southern', Central: 'Inner' };

/** A province's direction word in front of its nation's name: the adjective where the name would repeat it. */
export function provinceDirection(dir, nationName) {
  return ADJECTIVE[dir] && nationName.split(' ')[0] === dir ? ADJECTIVE[dir] : dir;
}

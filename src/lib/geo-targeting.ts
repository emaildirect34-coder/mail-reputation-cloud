/** Country targeting: a contact's country comes only from a verified click on a tracking link. */
const countryCode = /^[A-Z]{2}$/;

/** Country of the clicking visitor from the hosting edge header; unknown and Tor codes are ignored. */
export function clickCountry(headers: Headers) {
  const value = (headers.get('cf-ipcountry') ?? '').trim().toUpperCase();
  return countryCode.test(value) && value !== 'XX' ? value : null;
}

/** Empty target means every country. Otherwise contacts with no known country are excluded. */
export function countryAllowed(targets: readonly string[], country: string | null | undefined) {
  if (!targets.length) return true;
  return !!country && targets.includes(country);
}

const isoCodes = 'AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW XK'.split(' ');
const names = new Intl.DisplayNames(['fr'], { type: 'region' });
/** French name of an ISO country code. */
export const countryName = (code: string) => (code === 'XK' ? 'Kosovo' : names.of(code)) ?? code;
/** Every ISO 3166 country, sorted by French name. */
export const allCountries = isoCodes.map(code => [code, countryName(code)] as const).sort((a, b) => a[1].localeCompare(b[1], 'fr'));

// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Company from "./company.ts";

declare global { interface LooparDocuments { "Company": Company } }

export default defineEntity({
  name: "Company",
  module: "settings",
  default_list_view: "List",
  data_kind: "",
  is_single: 1,
  is_static: 0,
  is_virtual: 0,
  read_only: 0,
  include_in_installer: 0,
  installer_insert_only: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  is_submittable: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  __builder__: "",
  doc_structure: [
    {
      node: "cmp_55",
      element: TABS,
      data: { label: "Company" },
      elements: [
        {
          node: "cmp_18",
          element: TAB,
          data: { label: "Company", droppable: true },
          elements: [
            {
              node: "cmp_05",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "cmp_03",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_01",
                      element: INPUT,
                      data: {
                        name: "company_name",
                        label: "Company name",
                        required: 1,
                        in_list_view: 1,
                        description: "The name customers know you by. Printed on documents and emails.",
                      },
                    },
                  ],
                },
                {
                  node: "cmp_04",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_02",
                      element: INPUT,
                      data: {
                        name: "legal_name",
                        label: "Legal name",
                        description: "Registered name, when different (e.g. \"Acme Holdings LLC\").",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "cmp_10",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "cmp_08",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_06",
                      element: INPUT,
                      data: {
                        name: "tax_id_label",
                        label: "Tax ID label",
                        description: "What your tax ID is called where you operate: EIN, VAT, RFC, RTN, NIF…",
                      },
                    },
                  ],
                },
                {
                  node: "cmp_09",
                  element: COL,
                  data: {},
                  elements: [
                    { node: "cmp_07", element: INPUT, data: { name: "tax_id", label: "Tax ID" } },
                  ],
                },
              ],
            },
            {
              node: "cmp_17",
              element: ROW,
              data: { layout: "[33,33,34]" },
              elements: [
                {
                  node: "cmp_14",
                  element: COL,
                  data: {},
                  elements: [
                    { node: "cmp_11", element: INPUT, data: { name: "email", label: "Email", format: "email" } },
                  ],
                },
                {
                  node: "cmp_15",
                  element: COL,
                  data: {},
                  elements: [
                    { node: "cmp_12", element: INPUT, data: { name: "phone", label: "Phone" } },
                  ],
                },
                {
                  node: "cmp_16",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_13",
                      element: INPUT,
                      data: { name: "website", label: "Website", description: "e.g. https://example.com" },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "cmp_31",
          element: TAB,
          data: { label: "Address", droppable: true },
          elements: [
            {
              node: "cmp_19",
              element: TEXTAREA,
              data: {
                name: "address",
                label: "Street address",
                description: "Street, number, suite. One line per row.",
              },
            },
            {
              node: "cmp_26",
              element: ROW,
              data: { layout: "[33,33,34]" },
              elements: [
                {
                  node: "cmp_23",
                  element: COL,
                  data: {},
                  elements: [
                    { node: "cmp_20", element: INPUT, data: { name: "city", label: "City" } },
                  ],
                },
                {
                  node: "cmp_24",
                  element: COL,
                  data: {},
                  elements: [
                    { node: "cmp_21", element: INPUT, data: { name: "state", label: "State / Province / Region" } },
                  ],
                },
                {
                  node: "cmp_25",
                  element: COL,
                  data: {},
                  elements: [
                    { node: "cmp_22", element: INPUT, data: { name: "postal_code", label: "Postal code" } },
                  ],
                },
              ],
            },
            {
              node: "cmp_30",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "cmp_28",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_27",
                      element: SELECT,
                      data: {
                        name: "country",
                        label: "Country",
                        options: `AF:Afghanistan
AX:Åland Islands
AL:Albania
DZ:Algeria
AS:American Samoa
AD:Andorra
AO:Angola
AI:Anguilla
AQ:Antarctica
AG:Antigua & Barbuda
AR:Argentina
AM:Armenia
AW:Aruba
AU:Australia
AT:Austria
AZ:Azerbaijan
BS:Bahamas
BH:Bahrain
BD:Bangladesh
BB:Barbados
BY:Belarus
BE:Belgium
BZ:Belize
BJ:Benin
DY:Benin
BM:Bermuda
BT:Bhutan
BO:Bolivia
BA:Bosnia & Herzegovina
BW:Botswana
BV:Bouvet Island
BR:Brazil
IO:British Indian Ocean Territory
VG:British Virgin Islands
BN:Brunei
BG:Bulgaria
BF:Burkina Faso
HV:Burkina Faso
BI:Burundi
KH:Cambodia
CM:Cameroon
CA:Canada
CV:Cape Verde
BQ:Caribbean Netherlands
KY:Cayman Islands
CF:Central African Republic
TD:Chad
CL:Chile
CN:China
CX:Christmas Island
CC:Cocos (Keeling) Islands
CO:Colombia
KM:Comoros
CG:Congo - Brazzaville
CD:Congo - Kinshasa
ZR:Congo - Kinshasa
CK:Cook Islands
CR:Costa Rica
CI:Côte d’Ivoire
HR:Croatia
CU:Cuba
AN:Curaçao
CW:Curaçao
CY:Cyprus
CZ:Czechia
DK:Denmark
DJ:Djibouti
DM:Dominica
DO:Dominican Republic
EC:Ecuador
EG:Egypt
SV:El Salvador
GQ:Equatorial Guinea
ER:Eritrea
EE:Estonia
SZ:Eswatini
ET:Ethiopia
FK:Falkland Islands
FO:Faroe Islands
FJ:Fiji
FI:Finland
FR:France
FX:France
GF:French Guiana
PF:French Polynesia
TF:French Southern Territories
GA:Gabon
GM:Gambia
GE:Georgia
DD:Germany
DE:Germany
GH:Ghana
GI:Gibraltar
GR:Greece
GL:Greenland
GD:Grenada
GP:Guadeloupe
GU:Guam
GT:Guatemala
GG:Guernsey
GN:Guinea
GW:Guinea-Bissau
GY:Guyana
HT:Haiti
HM:Heard & McDonald Islands
HN:Honduras
HK:Hong Kong SAR China
HU:Hungary
IS:Iceland
IN:India
ID:Indonesia
IR:Iran
IQ:Iraq
IE:Ireland
IM:Isle of Man
IL:Israel
IT:Italy
JM:Jamaica
JP:Japan
JE:Jersey
JO:Jordan
KZ:Kazakhstan
KE:Kenya
KI:Kiribati
KW:Kuwait
KG:Kyrgyzstan
LA:Laos
LV:Latvia
LB:Lebanon
LS:Lesotho
LR:Liberia
LY:Libya
LI:Liechtenstein
LT:Lithuania
LU:Luxembourg
MO:Macao SAR China
MG:Madagascar
MW:Malawi
MY:Malaysia
MV:Maldives
ML:Mali
MT:Malta
MH:Marshall Islands
MQ:Martinique
MR:Mauritania
MU:Mauritius
YT:Mayotte
MX:Mexico
FM:Micronesia
MD:Moldova
MC:Monaco
MN:Mongolia
ME:Montenegro
MS:Montserrat
MA:Morocco
MZ:Mozambique
BU:Myanmar (Burma)
MM:Myanmar (Burma)
NA:Namibia
NR:Nauru
NP:Nepal
NL:Netherlands
NC:New Caledonia
NZ:New Zealand
NI:Nicaragua
NE:Niger
NG:Nigeria
NU:Niue
NF:Norfolk Island
KP:North Korea
MK:North Macedonia
MP:Northern Mariana Islands
NO:Norway
OM:Oman
PK:Pakistan
PW:Palau
PS:Palestinian Territories
PA:Panama
PG:Papua New Guinea
PY:Paraguay
PE:Peru
PH:Philippines
PN:Pitcairn Islands
PL:Poland
PT:Portugal
PR:Puerto Rico
QA:Qatar
RE:Réunion
RO:Romania
RU:Russia
SU:Russia
RW:Rwanda
WS:Samoa
SM:San Marino
ST:São Tomé & Príncipe
SA:Saudi Arabia
SN:Senegal
CS:Serbia
RS:Serbia
YU:Serbia
SC:Seychelles
SL:Sierra Leone
SG:Singapore
SX:Sint Maarten
SK:Slovakia
SI:Slovenia
SB:Solomon Islands
SO:Somalia
ZA:South Africa
GS:South Georgia & South Sandwich Islands
KR:South Korea
SS:South Sudan
ES:Spain
LK:Sri Lanka
BL:St. Barthélemy
SH:St. Helena
KN:St. Kitts & Nevis
LC:St. Lucia
MF:St. Martin
PM:St. Pierre & Miquelon
VC:St. Vincent & Grenadines
SD:Sudan
SR:Suriname
SJ:Svalbard & Jan Mayen
SE:Sweden
CH:Switzerland
SY:Syria
TW:Taiwan
TJ:Tajikistan
TZ:Tanzania
TH:Thailand
TL:Timor-Leste
TP:Timor-Leste
TG:Togo
TK:Tokelau
TO:Tonga
TT:Trinidad & Tobago
TN:Tunisia
TR:Türkiye
TM:Turkmenistan
TC:Turks & Caicos Islands
TV:Tuvalu
UM:U.S. Outlying Islands
VI:U.S. Virgin Islands
UG:Uganda
UA:Ukraine
AE:United Arab Emirates
GB:United Kingdom
UK:United Kingdom
US:United States
UY:Uruguay
UZ:Uzbekistan
NH:Vanuatu
VU:Vanuatu
VA:Vatican City
VE:Venezuela
VD:Vietnam
VN:Vietnam
WF:Wallis & Futuna
EH:Western Sahara
YD:Yemen
YE:Yemen
ZM:Zambia
RH:Zimbabwe
ZW:Zimbabwe`,
                      },
                    },
                  ],
                },
                { node: "cmp_29", element: COL, data: {} },
              ],
            },
          ],
        },
        {
          node: "cmp_44",
          element: TAB,
          data: { label: "Brand", droppable: true },
          elements: [
            {
              node: "cmp_38",
              element: ROW,
              data: { layout: "[33,33,34]" },
              elements: [
                {
                  node: "cmp_35",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_32",
                      element: IMAGE_INPUT,
                      data: { name: "logo", label: "Logo", accept: "image", description: "For light backgrounds." },
                    },
                  ],
                },
                {
                  node: "cmp_36",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_33",
                      element: IMAGE_INPUT,
                      data: {
                        name: "logo_dark",
                        label: "Logo (dark)",
                        accept: "image",
                        description: "For dark backgrounds. Falls back to the logo.",
                      },
                    },
                  ],
                },
                {
                  node: "cmp_37",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_34",
                      element: IMAGE_INPUT,
                      data: {
                        name: "logo_mark",
                        label: "Icon",
                        accept: "image",
                        description: "Square mark, for small places and favicons.",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "cmp_43",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "cmp_41",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_39",
                      element: COLOR_PICKER,
                      data: {
                        name: "brand_color",
                        label: "Brand color",
                        description: "Themes set to \"Company brand\" are built from this color.",
                      },
                    },
                  ],
                },
                {
                  node: "cmp_42",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_40",
                      element: COLOR_PICKER,
                      data: { name: "accent_color", label: "Accent color", description: "Optional second color." },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "cmp_54",
          element: TAB,
          data: { label: "Regional", droppable: true },
          elements: [
            {
              node: "cmp_49",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "cmp_47",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_45",
                      element: SELECT,
                      data: {
                        name: "currency",
                        label: "Currency",
                        options: `AED:AED — United Arab Emirates Dirham
AFN:AFN — Afghan Afghani
ALL:ALL — Albanian Lek
AMD:AMD — Armenian Dram
ANG:ANG — Netherlands Antillean Guilder
AOA:AOA — Angolan Kwanza
ARS:ARS — Argentine Peso
AUD:AUD — Australian Dollar
AWG:AWG — Aruban Florin
AZN:AZN — Azerbaijani Manat
BAM:BAM — Bosnia-Herzegovina Convertible Mark
BBD:BBD — Barbadian Dollar
BDT:BDT — Bangladeshi Taka
BGN:BGN — Bulgarian Lev
BHD:BHD — Bahraini Dinar
BIF:BIF — Burundian Franc
BMD:BMD — Bermudan Dollar
BND:BND — Brunei Dollar
BOB:BOB — Bolivian Boliviano
BRL:BRL — Brazilian Real
BSD:BSD — Bahamian Dollar
BTN:BTN — Bhutanese Ngultrum
BWP:BWP — Botswanan Pula
BYN:BYN — Belarusian Ruble
BZD:BZD — Belize Dollar
CAD:CAD — Canadian Dollar
CDF:CDF — Congolese Franc
CHF:CHF — Swiss Franc
CLP:CLP — Chilean Peso
CNY:CNY — Chinese Yuan
COP:COP — Colombian Peso
CRC:CRC — Costa Rican Colón
CUC:CUC — Cuban Convertible Peso
CUP:CUP — Cuban Peso
CVE:CVE — Cape Verdean Escudo
CZK:CZK — Czech Koruna
DJF:DJF — Djiboutian Franc
DKK:DKK — Danish Krone
DOP:DOP — Dominican Peso
DZD:DZD — Algerian Dinar
EGP:EGP — Egyptian Pound
ERN:ERN — Eritrean Nakfa
ETB:ETB — Ethiopian Birr
EUR:EUR — Euro
FJD:FJD — Fijian Dollar
FKP:FKP — Falkland Islands Pound
GBP:GBP — British Pound
GEL:GEL — Georgian Lari
GHS:GHS — Ghanaian Cedi
GIP:GIP — Gibraltar Pound
GMD:GMD — Gambian Dalasi
GNF:GNF — Guinean Franc
GTQ:GTQ — Guatemalan Quetzal
GYD:GYD — Guyanaese Dollar
HKD:HKD — Hong Kong Dollar
HNL:HNL — Honduran Lempira
HRK:HRK — Croatian Kuna
HTG:HTG — Haitian Gourde
HUF:HUF — Hungarian Forint
IDR:IDR — Indonesian Rupiah
ILS:ILS — Israeli New Shekel
INR:INR — Indian Rupee
IQD:IQD — Iraqi Dinar
IRR:IRR — Iranian Rial
ISK:ISK — Icelandic Króna
JMD:JMD — Jamaican Dollar
JOD:JOD — Jordanian Dinar
JPY:JPY — Japanese Yen
KES:KES — Kenyan Shilling
KGS:KGS — Kyrgyz Som
KHR:KHR — Cambodian Riel
KMF:KMF — Comorian Franc
KPW:KPW — North Korean Won
KRW:KRW — South Korean Won
KWD:KWD — Kuwaiti Dinar
KYD:KYD — Cayman Islands Dollar
KZT:KZT — Kazakhstani Tenge
LAK:LAK — Laotian Kip
LBP:LBP — Lebanese Pound
LKR:LKR — Sri Lankan Rupee
LRD:LRD — Liberian Dollar
LSL:LSL — Lesotho Loti
LYD:LYD — Libyan Dinar
MAD:MAD — Moroccan Dirham
MDL:MDL — Moldovan Leu
MGA:MGA — Malagasy Ariary
MKD:MKD — Macedonian Denar
MMK:MMK — Myanmar Kyat
MNT:MNT — Mongolian Tugrik
MOP:MOP — Macanese Pataca
MRU:MRU — Mauritanian Ouguiya
MUR:MUR — Mauritian Rupee
MVR:MVR — Maldivian Rufiyaa
MWK:MWK — Malawian Kwacha
MXN:MXN — Mexican Peso
MYR:MYR — Malaysian Ringgit
MZN:MZN — Mozambican Metical
NAD:NAD — Namibian Dollar
NGN:NGN — Nigerian Naira
NIO:NIO — Nicaraguan Córdoba
NOK:NOK — Norwegian Krone
NPR:NPR — Nepalese Rupee
NZD:NZD — New Zealand Dollar
OMR:OMR — Omani Rial
PAB:PAB — Panamanian Balboa
PEN:PEN — Peruvian Sol
PGK:PGK — Papua New Guinean Kina
PHP:PHP — Philippine Peso
PKR:PKR — Pakistani Rupee
PLN:PLN — Polish Zloty
PYG:PYG — Paraguayan Guarani
QAR:QAR — Qatari Riyal
RON:RON — Romanian Leu
RSD:RSD — Serbian Dinar
RUB:RUB — Russian Ruble
RWF:RWF — Rwandan Franc
SAR:SAR — Saudi Riyal
SBD:SBD — Solomon Islands Dollar
SCR:SCR — Seychellois Rupee
SDG:SDG — Sudanese Pound
SEK:SEK — Swedish Krona
SGD:SGD — Singapore Dollar
SHP:SHP — St. Helena Pound
SLE:SLE — Sierra Leonean Leone
SLL:SLL — Sierra Leonean Leone (1964—2022)
SOS:SOS — Somali Shilling
SRD:SRD — Surinamese Dollar
SSP:SSP — South Sudanese Pound
STN:STN — São Tomé & Príncipe Dobra
SVC:SVC — Salvadoran Colón
SYP:SYP — Syrian Pound
SZL:SZL — Swazi Lilangeni
THB:THB — Thai Baht
TJS:TJS — Tajikistani Somoni
TMT:TMT — Turkmenistani Manat
TND:TND — Tunisian Dinar
TOP:TOP — Tongan Paʻanga
TRY:TRY — Turkish Lira
TTD:TTD — Trinidad & Tobago Dollar
TWD:TWD — New Taiwan Dollar
TZS:TZS — Tanzanian Shilling
UAH:UAH — Ukrainian Hryvnia
UGX:UGX — Ugandan Shilling
USD:USD — US Dollar
UYU:UYU — Uruguayan Peso
UZS:UZS — Uzbekistani Som
VES:VES — Venezuelan Bolívar
VND:VND — Vietnamese Dong
VUV:VUV — Vanuatu Vatu
WST:WST — Samoan Tala
XAF:XAF — Central African CFA Franc
XCD:XCD — East Caribbean Dollar
XCG:XCG — Caribbean guilder
XDR:XDR — Special Drawing Rights
XOF:XOF — West African CFA Franc
XPF:XPF — CFP Franc
XSU:XSU — Sucre
YER:YER — Yemeni Rial
ZAR:ZAR — South African Rand
ZMW:ZMW — Zambian Kwacha
ZWG:ZWG — Zimbabwean Gold
ZWL:ZWL — Zimbabwean Dollar (2009–2024)`,
                      },
                    },
                  ],
                },
                {
                  node: "cmp_48",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_46",
                      element: SELECT,
                      data: {
                        name: "time_zone",
                        label: "Time zone",
                        options: `Africa/Abidjan:Africa/Abidjan
Africa/Accra:Africa/Accra
Africa/Addis_Ababa:Africa/Addis Ababa
Africa/Algiers:Africa/Algiers
Africa/Asmera:Africa/Asmera
Africa/Bamako:Africa/Bamako
Africa/Bangui:Africa/Bangui
Africa/Banjul:Africa/Banjul
Africa/Bissau:Africa/Bissau
Africa/Blantyre:Africa/Blantyre
Africa/Brazzaville:Africa/Brazzaville
Africa/Bujumbura:Africa/Bujumbura
Africa/Cairo:Africa/Cairo
Africa/Casablanca:Africa/Casablanca
Africa/Ceuta:Africa/Ceuta
Africa/Conakry:Africa/Conakry
Africa/Dakar:Africa/Dakar
Africa/Dar_es_Salaam:Africa/Dar es Salaam
Africa/Djibouti:Africa/Djibouti
Africa/Douala:Africa/Douala
Africa/El_Aaiun:Africa/El Aaiun
Africa/Freetown:Africa/Freetown
Africa/Gaborone:Africa/Gaborone
Africa/Harare:Africa/Harare
Africa/Johannesburg:Africa/Johannesburg
Africa/Juba:Africa/Juba
Africa/Kampala:Africa/Kampala
Africa/Khartoum:Africa/Khartoum
Africa/Kigali:Africa/Kigali
Africa/Kinshasa:Africa/Kinshasa
Africa/Lagos:Africa/Lagos
Africa/Libreville:Africa/Libreville
Africa/Lome:Africa/Lome
Africa/Luanda:Africa/Luanda
Africa/Lubumbashi:Africa/Lubumbashi
Africa/Lusaka:Africa/Lusaka
Africa/Malabo:Africa/Malabo
Africa/Maputo:Africa/Maputo
Africa/Maseru:Africa/Maseru
Africa/Mbabane:Africa/Mbabane
Africa/Mogadishu:Africa/Mogadishu
Africa/Monrovia:Africa/Monrovia
Africa/Nairobi:Africa/Nairobi
Africa/Ndjamena:Africa/Ndjamena
Africa/Niamey:Africa/Niamey
Africa/Nouakchott:Africa/Nouakchott
Africa/Ouagadougou:Africa/Ouagadougou
Africa/Porto-Novo:Africa/Porto-Novo
Africa/Sao_Tome:Africa/Sao Tome
Africa/Tripoli:Africa/Tripoli
Africa/Tunis:Africa/Tunis
Africa/Windhoek:Africa/Windhoek
America/Adak:America/Adak
America/Anchorage:America/Anchorage
America/Anguilla:America/Anguilla
America/Antigua:America/Antigua
America/Araguaina:America/Araguaina
America/Argentina/La_Rioja:America/Argentina/La Rioja
America/Argentina/Rio_Gallegos:America/Argentina/Rio Gallegos
America/Argentina/Salta:America/Argentina/Salta
America/Argentina/San_Juan:America/Argentina/San Juan
America/Argentina/San_Luis:America/Argentina/San Luis
America/Argentina/Tucuman:America/Argentina/Tucuman
America/Argentina/Ushuaia:America/Argentina/Ushuaia
America/Aruba:America/Aruba
America/Asuncion:America/Asuncion
America/Bahia:America/Bahia
America/Bahia_Banderas:America/Bahia Banderas
America/Barbados:America/Barbados
America/Belem:America/Belem
America/Belize:America/Belize
America/Blanc-Sablon:America/Blanc-Sablon
America/Boa_Vista:America/Boa Vista
America/Bogota:America/Bogota
America/Boise:America/Boise
America/Buenos_Aires:America/Buenos Aires
America/Cambridge_Bay:America/Cambridge Bay
America/Campo_Grande:America/Campo Grande
America/Cancun:America/Cancun
America/Caracas:America/Caracas
America/Catamarca:America/Catamarca
America/Cayenne:America/Cayenne
America/Cayman:America/Cayman
America/Chicago:America/Chicago
America/Chihuahua:America/Chihuahua
America/Ciudad_Juarez:America/Ciudad Juarez
America/Coral_Harbour:America/Coral Harbour
America/Cordoba:America/Cordoba
America/Costa_Rica:America/Costa Rica
America/Coyhaique:America/Coyhaique
America/Creston:America/Creston
America/Cuiaba:America/Cuiaba
America/Curacao:America/Curacao
America/Danmarkshavn:America/Danmarkshavn
America/Dawson:America/Dawson
America/Dawson_Creek:America/Dawson Creek
America/Denver:America/Denver
America/Detroit:America/Detroit
America/Dominica:America/Dominica
America/Edmonton:America/Edmonton
America/Eirunepe:America/Eirunepe
America/El_Salvador:America/El Salvador
America/Fort_Nelson:America/Fort Nelson
America/Fortaleza:America/Fortaleza
America/Glace_Bay:America/Glace Bay
America/Godthab:America/Godthab
America/Goose_Bay:America/Goose Bay
America/Grand_Turk:America/Grand Turk
America/Grenada:America/Grenada
America/Guadeloupe:America/Guadeloupe
America/Guatemala:America/Guatemala
America/Guayaquil:America/Guayaquil
America/Guyana:America/Guyana
America/Halifax:America/Halifax
America/Havana:America/Havana
America/Hermosillo:America/Hermosillo
America/Indiana/Knox:America/Indiana/Knox
America/Indiana/Marengo:America/Indiana/Marengo
America/Indiana/Petersburg:America/Indiana/Petersburg
America/Indiana/Tell_City:America/Indiana/Tell City
America/Indiana/Vevay:America/Indiana/Vevay
America/Indiana/Vincennes:America/Indiana/Vincennes
America/Indiana/Winamac:America/Indiana/Winamac
America/Indianapolis:America/Indianapolis
America/Inuvik:America/Inuvik
America/Iqaluit:America/Iqaluit
America/Jamaica:America/Jamaica
America/Jujuy:America/Jujuy
America/Juneau:America/Juneau
America/Kentucky/Monticello:America/Kentucky/Monticello
America/Kralendijk:America/Kralendijk
America/La_Paz:America/La Paz
America/Lima:America/Lima
America/Los_Angeles:America/Los Angeles
America/Louisville:America/Louisville
America/Lower_Princes:America/Lower Princes
America/Maceio:America/Maceio
America/Managua:America/Managua
America/Manaus:America/Manaus
America/Marigot:America/Marigot
America/Martinique:America/Martinique
America/Matamoros:America/Matamoros
America/Mazatlan:America/Mazatlan
America/Mendoza:America/Mendoza
America/Menominee:America/Menominee
America/Merida:America/Merida
America/Metlakatla:America/Metlakatla
America/Mexico_City:America/Mexico City
America/Miquelon:America/Miquelon
America/Moncton:America/Moncton
America/Monterrey:America/Monterrey
America/Montevideo:America/Montevideo
America/Montserrat:America/Montserrat
America/Nassau:America/Nassau
America/New_York:America/New York
America/Nome:America/Nome
America/Noronha:America/Noronha
America/North_Dakota/Beulah:America/North Dakota/Beulah
America/North_Dakota/Center:America/North Dakota/Center
America/North_Dakota/New_Salem:America/North Dakota/New Salem
America/Ojinaga:America/Ojinaga
America/Panama:America/Panama
America/Paramaribo:America/Paramaribo
America/Phoenix:America/Phoenix
America/Port-au-Prince:America/Port-au-Prince
America/Port_of_Spain:America/Port of Spain
America/Porto_Velho:America/Porto Velho
America/Puerto_Rico:America/Puerto Rico
America/Punta_Arenas:America/Punta Arenas
America/Rankin_Inlet:America/Rankin Inlet
America/Recife:America/Recife
America/Regina:America/Regina
America/Resolute:America/Resolute
America/Rio_Branco:America/Rio Branco
America/Santarem:America/Santarem
America/Santiago:America/Santiago
America/Santo_Domingo:America/Santo Domingo
America/Sao_Paulo:America/Sao Paulo
America/Scoresbysund:America/Scoresbysund
America/Sitka:America/Sitka
America/St_Barthelemy:America/St Barthelemy
America/St_Johns:America/St Johns
America/St_Kitts:America/St Kitts
America/St_Lucia:America/St Lucia
America/St_Thomas:America/St Thomas
America/St_Vincent:America/St Vincent
America/Swift_Current:America/Swift Current
America/Tegucigalpa:America/Tegucigalpa
America/Thule:America/Thule
America/Tijuana:America/Tijuana
America/Toronto:America/Toronto
America/Tortola:America/Tortola
America/Vancouver:America/Vancouver
America/Whitehorse:America/Whitehorse
America/Winnipeg:America/Winnipeg
America/Yakutat:America/Yakutat
Antarctica/Casey:Antarctica/Casey
Antarctica/Davis:Antarctica/Davis
Antarctica/DumontDUrville:Antarctica/DumontDUrville
Antarctica/Macquarie:Antarctica/Macquarie
Antarctica/Mawson:Antarctica/Mawson
Antarctica/McMurdo:Antarctica/McMurdo
Antarctica/Palmer:Antarctica/Palmer
Antarctica/Rothera:Antarctica/Rothera
Antarctica/Syowa:Antarctica/Syowa
Antarctica/Troll:Antarctica/Troll
Antarctica/Vostok:Antarctica/Vostok
Arctic/Longyearbyen:Arctic/Longyearbyen
Asia/Aden:Asia/Aden
Asia/Almaty:Asia/Almaty
Asia/Amman:Asia/Amman
Asia/Anadyr:Asia/Anadyr
Asia/Aqtau:Asia/Aqtau
Asia/Aqtobe:Asia/Aqtobe
Asia/Ashgabat:Asia/Ashgabat
Asia/Atyrau:Asia/Atyrau
Asia/Baghdad:Asia/Baghdad
Asia/Bahrain:Asia/Bahrain
Asia/Baku:Asia/Baku
Asia/Bangkok:Asia/Bangkok
Asia/Barnaul:Asia/Barnaul
Asia/Beirut:Asia/Beirut
Asia/Bishkek:Asia/Bishkek
Asia/Brunei:Asia/Brunei
Asia/Calcutta:Asia/Calcutta
Asia/Chita:Asia/Chita
Asia/Colombo:Asia/Colombo
Asia/Damascus:Asia/Damascus
Asia/Dhaka:Asia/Dhaka
Asia/Dili:Asia/Dili
Asia/Dubai:Asia/Dubai
Asia/Dushanbe:Asia/Dushanbe
Asia/Famagusta:Asia/Famagusta
Asia/Gaza:Asia/Gaza
Asia/Hebron:Asia/Hebron
Asia/Hong_Kong:Asia/Hong Kong
Asia/Hovd:Asia/Hovd
Asia/Irkutsk:Asia/Irkutsk
Asia/Jakarta:Asia/Jakarta
Asia/Jayapura:Asia/Jayapura
Asia/Jerusalem:Asia/Jerusalem
Asia/Kabul:Asia/Kabul
Asia/Kamchatka:Asia/Kamchatka
Asia/Karachi:Asia/Karachi
Asia/Katmandu:Asia/Katmandu
Asia/Khandyga:Asia/Khandyga
Asia/Krasnoyarsk:Asia/Krasnoyarsk
Asia/Kuala_Lumpur:Asia/Kuala Lumpur
Asia/Kuching:Asia/Kuching
Asia/Kuwait:Asia/Kuwait
Asia/Macau:Asia/Macau
Asia/Magadan:Asia/Magadan
Asia/Makassar:Asia/Makassar
Asia/Manila:Asia/Manila
Asia/Muscat:Asia/Muscat
Asia/Nicosia:Asia/Nicosia
Asia/Novokuznetsk:Asia/Novokuznetsk
Asia/Novosibirsk:Asia/Novosibirsk
Asia/Omsk:Asia/Omsk
Asia/Oral:Asia/Oral
Asia/Phnom_Penh:Asia/Phnom Penh
Asia/Pontianak:Asia/Pontianak
Asia/Pyongyang:Asia/Pyongyang
Asia/Qatar:Asia/Qatar
Asia/Qostanay:Asia/Qostanay
Asia/Qyzylorda:Asia/Qyzylorda
Asia/Rangoon:Asia/Rangoon
Asia/Riyadh:Asia/Riyadh
Asia/Saigon:Asia/Saigon
Asia/Sakhalin:Asia/Sakhalin
Asia/Samarkand:Asia/Samarkand
Asia/Seoul:Asia/Seoul
Asia/Shanghai:Asia/Shanghai
Asia/Singapore:Asia/Singapore
Asia/Srednekolymsk:Asia/Srednekolymsk
Asia/Taipei:Asia/Taipei
Asia/Tashkent:Asia/Tashkent
Asia/Tbilisi:Asia/Tbilisi
Asia/Tehran:Asia/Tehran
Asia/Thimphu:Asia/Thimphu
Asia/Tokyo:Asia/Tokyo
Asia/Tomsk:Asia/Tomsk
Asia/Ulaanbaatar:Asia/Ulaanbaatar
Asia/Urumqi:Asia/Urumqi
Asia/Ust-Nera:Asia/Ust-Nera
Asia/Vientiane:Asia/Vientiane
Asia/Vladivostok:Asia/Vladivostok
Asia/Yakutsk:Asia/Yakutsk
Asia/Yekaterinburg:Asia/Yekaterinburg
Asia/Yerevan:Asia/Yerevan
Atlantic/Azores:Atlantic/Azores
Atlantic/Bermuda:Atlantic/Bermuda
Atlantic/Canary:Atlantic/Canary
Atlantic/Cape_Verde:Atlantic/Cape Verde
Atlantic/Faeroe:Atlantic/Faeroe
Atlantic/Madeira:Atlantic/Madeira
Atlantic/Reykjavik:Atlantic/Reykjavik
Atlantic/South_Georgia:Atlantic/South Georgia
Atlantic/St_Helena:Atlantic/St Helena
Atlantic/Stanley:Atlantic/Stanley
Australia/Adelaide:Australia/Adelaide
Australia/Brisbane:Australia/Brisbane
Australia/Broken_Hill:Australia/Broken Hill
Australia/Darwin:Australia/Darwin
Australia/Eucla:Australia/Eucla
Australia/Hobart:Australia/Hobart
Australia/Lindeman:Australia/Lindeman
Australia/Lord_Howe:Australia/Lord Howe
Australia/Melbourne:Australia/Melbourne
Australia/Perth:Australia/Perth
Australia/Sydney:Australia/Sydney
Europe/Amsterdam:Europe/Amsterdam
Europe/Andorra:Europe/Andorra
Europe/Astrakhan:Europe/Astrakhan
Europe/Athens:Europe/Athens
Europe/Belgrade:Europe/Belgrade
Europe/Berlin:Europe/Berlin
Europe/Bratislava:Europe/Bratislava
Europe/Brussels:Europe/Brussels
Europe/Bucharest:Europe/Bucharest
Europe/Budapest:Europe/Budapest
Europe/Busingen:Europe/Busingen
Europe/Chisinau:Europe/Chisinau
Europe/Copenhagen:Europe/Copenhagen
Europe/Dublin:Europe/Dublin
Europe/Gibraltar:Europe/Gibraltar
Europe/Guernsey:Europe/Guernsey
Europe/Helsinki:Europe/Helsinki
Europe/Isle_of_Man:Europe/Isle of Man
Europe/Istanbul:Europe/Istanbul
Europe/Jersey:Europe/Jersey
Europe/Kaliningrad:Europe/Kaliningrad
Europe/Kiev:Europe/Kiev
Europe/Kirov:Europe/Kirov
Europe/Lisbon:Europe/Lisbon
Europe/Ljubljana:Europe/Ljubljana
Europe/London:Europe/London
Europe/Luxembourg:Europe/Luxembourg
Europe/Madrid:Europe/Madrid
Europe/Malta:Europe/Malta
Europe/Mariehamn:Europe/Mariehamn
Europe/Minsk:Europe/Minsk
Europe/Monaco:Europe/Monaco
Europe/Moscow:Europe/Moscow
Europe/Oslo:Europe/Oslo
Europe/Paris:Europe/Paris
Europe/Podgorica:Europe/Podgorica
Europe/Prague:Europe/Prague
Europe/Riga:Europe/Riga
Europe/Rome:Europe/Rome
Europe/Samara:Europe/Samara
Europe/San_Marino:Europe/San Marino
Europe/Sarajevo:Europe/Sarajevo
Europe/Saratov:Europe/Saratov
Europe/Simferopol:Europe/Simferopol
Europe/Skopje:Europe/Skopje
Europe/Sofia:Europe/Sofia
Europe/Stockholm:Europe/Stockholm
Europe/Tallinn:Europe/Tallinn
Europe/Tirane:Europe/Tirane
Europe/Ulyanovsk:Europe/Ulyanovsk
Europe/Vaduz:Europe/Vaduz
Europe/Vatican:Europe/Vatican
Europe/Vienna:Europe/Vienna
Europe/Vilnius:Europe/Vilnius
Europe/Volgograd:Europe/Volgograd
Europe/Warsaw:Europe/Warsaw
Europe/Zagreb:Europe/Zagreb
Europe/Zurich:Europe/Zurich
Indian/Antananarivo:Indian/Antananarivo
Indian/Chagos:Indian/Chagos
Indian/Christmas:Indian/Christmas
Indian/Cocos:Indian/Cocos
Indian/Comoro:Indian/Comoro
Indian/Kerguelen:Indian/Kerguelen
Indian/Mahe:Indian/Mahe
Indian/Maldives:Indian/Maldives
Indian/Mauritius:Indian/Mauritius
Indian/Mayotte:Indian/Mayotte
Indian/Reunion:Indian/Reunion
Pacific/Apia:Pacific/Apia
Pacific/Auckland:Pacific/Auckland
Pacific/Bougainville:Pacific/Bougainville
Pacific/Chatham:Pacific/Chatham
Pacific/Easter:Pacific/Easter
Pacific/Efate:Pacific/Efate
Pacific/Enderbury:Pacific/Enderbury
Pacific/Fakaofo:Pacific/Fakaofo
Pacific/Fiji:Pacific/Fiji
Pacific/Funafuti:Pacific/Funafuti
Pacific/Galapagos:Pacific/Galapagos
Pacific/Gambier:Pacific/Gambier
Pacific/Guadalcanal:Pacific/Guadalcanal
Pacific/Guam:Pacific/Guam
Pacific/Honolulu:Pacific/Honolulu
Pacific/Kiritimati:Pacific/Kiritimati
Pacific/Kosrae:Pacific/Kosrae
Pacific/Kwajalein:Pacific/Kwajalein
Pacific/Majuro:Pacific/Majuro
Pacific/Marquesas:Pacific/Marquesas
Pacific/Midway:Pacific/Midway
Pacific/Nauru:Pacific/Nauru
Pacific/Niue:Pacific/Niue
Pacific/Norfolk:Pacific/Norfolk
Pacific/Noumea:Pacific/Noumea
Pacific/Pago_Pago:Pacific/Pago Pago
Pacific/Palau:Pacific/Palau
Pacific/Pitcairn:Pacific/Pitcairn
Pacific/Ponape:Pacific/Ponape
Pacific/Port_Moresby:Pacific/Port Moresby
Pacific/Rarotonga:Pacific/Rarotonga
Pacific/Saipan:Pacific/Saipan
Pacific/Tahiti:Pacific/Tahiti
Pacific/Tarawa:Pacific/Tarawa
Pacific/Tongatapu:Pacific/Tongatapu
Pacific/Truk:Pacific/Truk
Pacific/Wake:Pacific/Wake
Pacific/Wallis:Pacific/Wallis`,
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "cmp_53",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "cmp_51",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "cmp_50",
                      element: SELECT,
                      data: {
                        name: "date_format",
                        label: "Date format",
                        options: `YYYY-MM-DD:YYYY-MM-DD
DD/MM/YYYY:DD/MM/YYYY
MM/DD/YYYY:MM/DD/YYYY`,
                        default_value: "YYYY-MM-DD",
                      },
                    },
                  ],
                },
                { node: "cmp_52", element: COL, data: {} },
              ],
            },
          ],
        },
      ],
    },
  ],
  search_fields: "",
  title_fields: "",
  naming_series: "",
  extends_entity: "",
  resources: [],
  __version__: 73,
  __ENTITY__: "Entity",
});

/**
 * What a Tring error answer means for tirumi: which category (what a person
 * must do), whether anything can have reached the printer, and whether a
 * retry is the right thing.
 *
 * Two dialects (server 3.4.x and 3.5.x, see tring-xml.ts):
 *  - 3.4.x answers with numeric codes: <Naziv>Nema_papira</Naziv><Vrijednost>503</Vrijednost>
 *    (Tring manual 2010/11, section 8: Partner 400 to 699, Favourite Plus 600 to 699).
 *  - 3.5.x answers with the error's NAME as the value:
 *    <Naziv>Stampanje reklamiranog racuna</Naziv><Vrijednost>ERROR_FISCAL_INSUFFICIENT_MONEY</Vrijednost>
 *    (programmer's manual v3.0.1, section 8). The same numbers mean other
 *    things there (503 is MODEM_SIM_PIN_REQUIRED), so a number is NEVER read
 *    with the 3.4 table on a 3.5 device.
 *
 * Rules that keep "never twice" safe:
 *  - A code or name this file does not know is `unknown` (the device cannot
 *    be proven not to have printed); the counters check (tring-info.ts) then
 *    settles it.
 *  - Only a code that proves nothing reached the printer is `retryable`
 *    (400 printer link down, 401 and 655 operator not logged in).
 *
 * UNVERIFIED ON A DEVICE. The 3.4 table maps Tring's published code numbers to tirumi's own categories and wording; the 3.5
 * rules classify the published names by pattern. Rehearse every row on the
 * emulator and then on an unfiscalised test device
 * (docs/connectors/tring-fiscal.md, "What only the emulator or Tring can confirm").
 */
import { answerValue, type KasaOdgovor, type TringGeneration } from './tring-xml.ts';
import type { FiscalErrorCategory } from './types.ts';

export interface ClassifiedError {
  category: FiscalErrorCategory;
  /** True only when nothing reached the printer and the same command may be sent again. */
  retryable: boolean;
  /** 'failed': the device answered and did not print. 'unknown': it may or may not have printed. */
  outcome: 'failed' | 'unknown';
  /** The codes or names as the device sent them. */
  codes: string[];
  /** A readable line for staff. */
  text: string;
}

/** Hints shown to staff, by category (the device text is added after). */
export const CATEGORY_HINT: Record<FiscalErrorCategory, string> = {
  paper: 'The fiscal printer is out of paper or cannot print: fix it, then check the device',
  z_required: 'The device needs its daily report (Z) before more sales: make the Z report',
  servicer: 'A fiscal-memory, journal or seal problem: call the authorised servicer',
  link: 'The fiscal device or its terminal cannot be reached: check the cable, power and Tring.Fiscal.Server',
  data: 'The request was refused as wrong (article, tax group or amount): this is a setup fault, not a printer fault',
  login: 'The operator was not logged in',
  cash: 'The device does not hold enough cash (or that payment type) for this refund: put the cash in first',
  identity: 'This is not the fiscal device this connection was set up for',
  other: 'The device reported an error',
};

type Row = [category: FiscalErrorCategory, text: string, retryable?: boolean];

/**
 * Server 3.4.x: the numeric codes of the 2010/11 manual's error section (section 8), with tirumi's own category and short description.
 * 499 and 507 are "unknown error" and are handled as unknown below.
 */
const OLD_CODES: Record<number, Row> = {
  400: ['link', 'printer link down', true],
  401: ['login', 'operator not logged in', true],
  410: ['servicer', 'device clock invalid'],
  411: ['servicer', 'device clock earlier than the fiscalisation time'],
  412: ['z_required', 'daily report (Z) required'],
  413: ['servicer', 'fiscal memory fault'],
  414: ['servicer', 'device already fiscalised'],
  415: ['data', 'tax group does not exist'],
  416: ['data', 'no electronic journal, or a wrong parameter'],
  417: ['servicer', 'service jumper missing'],
  418: ['servicer', 'wrong time'],
  430: ['servicer', 'time earlier than the fiscalisation time'],
  431: ['servicer', 'daylight-saving change already made'],
  440: ['servicer', 'fiscal memory full (tax changes)'],
  441: ['servicer', 'fiscal memory full (reports)'],
  442: ['servicer', 'fiscal memory full (resets)'],
  470: ['data', 'tax rates identical'],
  500: ['servicer', 'fiscal memory, electronic journal or modem fault'],
  501: ['servicer', 'invalid time'],
  502: ['servicer', 'invalid fiscal time'],
  503: ['paper', 'out of paper'],
  504: ['paper', 'printer too hot'],
  505: ['servicer', 'maximum number of daily reports reached'],
  506: ['servicer', 'maximum number of resets reached'],
  508: ['data', 'invalid command'],
  509: ['data', 'undefined tax group'],
  510: ['data', 'undefined article (is the article-management setting on?)'],
  511: ['data', 'article limit reached'],
  512: ['data', 'zero quantity or price, display fault or zero payment'],
  513: ['data', 'price, quantity or payment out of range'],
  514: ['z_required', 'daily total out of range'],
  515: ['data', 'sale or payment out of range'],
  516: ['data', 'too many receipt or refund lines'],
  517: ['data', 'refund amount out of range'],
  518: ['data', 'no article to refund, a discount problem or a non-fiscal text fault'],
  519: ['servicer', 'make the daily report and remove the service jumper: IOSA not in order'],
  520: ['data', 'bad quantity format, or the client limit in RAM reached'],
  521: ['data', 'payment amount out of range'],
  522: ['data', 'wrong payment type, service in progress or mode not allowed'],
  523: ['data', 'card or cheque payment larger than the receipt'],
  524: ['data', 'payments add up to more than the receipt'],
  525: ['data', 'command not valid in the current status'],
  526: ['data', 'wrong parameter'],
  527: ['link', 'terminal problem, no answer'],
  528: ['link', 'electronic journal not connected'],
  529: ['servicer', 'electronic journal full'],
  530: ['data', 'problem selling or adding a new article'],
  531: ['servicer', 'electronic journal empty or replaced'],
  // TringFavourite Plus (600 to 699)
  601: ['data', 'receipt full'],
  602: ['data', 'quantity or amount out of range'],
  603: ['cash', 'not enough money or quantity'],
  604: ['data', 'no line to sell or reverse'],
  605: ['data', 'article not programmed'],
  606: ['data', 'request not valid'],
  607: ['data', 'price not valid or missing'],
  608: ['data', 'quantity not valid or missing'],
  609: ['link', 'no link to the PC'],
  610: ['data', 'request not valid for the device\'s current status'],
  611: ['data', 'sale per article out of range'],
  614: ['z_required', 'daily sales out of range (run the daily report)'],
  615: ['z_required', 'sales per operator out of range (run the operator report)'],
  616: ['paper', 'out of paper'],
  617: ['paper', 'printer overheated'],
  655: ['login', 'operator not logged in', true],
};

/** Codes the manual calls "unknown error": the device cannot say whether it printed. */
const OLD_AMBIGUOUS = new Set([499, 507]);

/**
 * Server 3.5.x: names of the published error list (programmer's manual v3.0.1
 * section 8), classified by pattern, first match wins. `unknown` rows are the
 * ones raised from inside a running command (timeout, cancel, global errors),
 * after which the printer may have run.
 */
const NEW_RULES: [RegExp, FiscalErrorCategory, 'failed' | 'unknown'][] = [
  [/TIMEOUT|GLOBAL_ERROR|OVERFLOW_ON_CANCEL|TRANSFER_CANNOT|ERROR_MISMATCH|ERROR_INT_OVERFLOW/, 'other', 'unknown'],
  [/INSUFFICIENT_MONEY/, 'cash', 'failed'],
  [/NO_PAPA?ER|PRINTER_ERR_SENSOR|PRINTER_ERR_TEMP|COOLING_DOWN/, 'paper', 'failed'],
  [/PRINTER_ERR_INVALID_TEXT|PRINTER_ERR_INVALID/, 'data', 'failed'],
  [/^PRINTER_|INIT_PRINTER|TEST_PRINTER/, 'servicer', 'failed'],
  [/FORBID(D)?EN_PERIOD|INVALID_PERIOD|SAME_Z_REPORT|SAME_TAXES/, 'data', 'failed'],
  [/NO_JUMPER|SERVICE_MODE|TEST_MODE|NOT_FISCALIZED|FACTORY_DATA|DECRYPT|COUNTER|SECURE_FM|INVALID_IBFM|BACKUP|SERVPASS|FM_READ|^EC_FR_|^ERROR_EJ_|SDCARD|^SPI_|^RTC|INVALID_DATETIME|LAST_FISCAL_DATE|FISCALIZATION_DATA|NO_DATA_FOR_TRANSFER/, 'servicer', 'failed'],
  [/ITEM|TAX|INPUT|ARGUMENT|INVALID_STATUS|OPERATION_NOT_ALLOWED|OPERATION_CANCELED|NOT_CONFIRMED|PASSWORD|RECEIPT_CLOSED|SUBTOTAL|INVOICE_FILE|CASHIER/, 'data', 'failed'],
  [/UART|COMPORT/, 'link', 'failed'],
  // A terminal or modem problem: the device keeps selling and sends later (reset F), so it must not stop sales.
  [/MODEM|CRYPTO_TERMINAL|FTP|GPRS|SIM_|EBON/, 'other', 'failed'],
];

const PRIORITY: FiscalErrorCategory[] = ['servicer', 'paper', 'z_required', 'identity', 'link', 'cash', 'data', 'login', 'other'];

/** The error words in an answer: numeric codes (3.4) or UPPER_CASE names (3.5). */
function tokensOf(a: KasaOdgovor): { name: string; value: string }[] {
  return a.answers.filter((x) => x.value !== '' || x.name !== '').map((x) => ({ name: x.name, value: x.value }));
}

const isErrorName = (v: string): boolean => /^[A-Z][A-Z0-9_]{3,}$/.test(v);

/**
 * Classify a `Greska` answer for the given server generation. Never throws;
 * an answer with no recognisable code is `unknown`.
 */
export function classifyTringError(a: KasaOdgovor, generation: TringGeneration): ClassifiedError {
  const toks = tokensOf(a);
  const codes: string[] = [];
  const found: { category: FiscalErrorCategory; outcome: 'failed' | 'unknown'; retryable: boolean; text: string }[] = [];

  for (const t of toks) {
    const v = t.value.trim();
    const asNumber = /^-?\d+$/.test(v) ? Number(v) : null;
    codes.push(v || t.name);
    if (isErrorName(v)) {
      const rule = NEW_RULES.find(([re]) => re.test(v));
      found.push(rule
        ? { category: rule[1], outcome: rule[2], retryable: false, text: `${v}` }
        : { category: 'other', outcome: 'unknown', retryable: false, text: `${v}` });
    } else if (asNumber !== null && generation === '3.4') {
      if (OLD_AMBIGUOUS.has(asNumber)) {
        found.push({ category: 'other', outcome: 'unknown', retryable: false, text: `${t.name || 'Greska'} (${v})` });
      } else {
        const row = OLD_CODES[asNumber];
        found.push(row
          ? { category: row[0], outcome: 'failed', retryable: row[2] === true, text: `${t.name || row[1]} (${v})` }
          : { category: 'other', outcome: 'unknown', retryable: false, text: `${t.name || 'Greska'} (${v})` });
      }
    } else if (asNumber !== null) {
      // A number from a 3.5 device: its numbering is not the 3.4 table. Say what it was, claim nothing.
      found.push({ category: 'other', outcome: 'unknown', retryable: false, text: `${t.name || 'Greska'} (${v})` });
    }
  }

  if (found.length === 0) {
    return { category: 'other', retryable: false, outcome: 'unknown', codes, text: 'The device reported an error it cannot explain' };
  }
  const outcome = found.some((f) => f.outcome === 'unknown') ? 'unknown' : 'failed';
  const category = PRIORITY.find((c) => found.some((f) => f.category === c)) ?? 'other';
  const retryable = outcome === 'failed' && found.every((f) => f.retryable);
  return { category, retryable, outcome, codes, text: found.map((f) => f.text).join(', ') };
}

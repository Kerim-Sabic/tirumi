/** What the offline band, the list of waiting actions and the marks say (staff screens are in English). */

export type Device = 'phone' | 'tablet' | 'till';

const actions = (n: number) => `${n} ${n === 1 ? 'action' : 'actions'}`;

export const sentText = (n: number) => (n === 1 ? 'The saved action was sent' : `All ${n} saved actions were sent`);

export interface BandText {
  title: string;
  detail: string;
  tone: 'offline' | 'sending' | 'attention';
}

/**
 * The band's two lines:
 *   offline             "Offline: 3 actions waiting" · "Last sync 21:04. Keep working: …"
 *   server unreachable  "No connection to the server: 3 actions waiting" · "Trying again by itself. …"
 *   back, sending       "Back online: sending 3 actions…"
 *   server out of reach, nothing waiting   "No connection to the server" · "Last sync 21:04. Keep working: …"
 *   needs a look        "1 action needs a look" (also when online and nothing waits)
 */
export function bandText(s: { online: boolean; reachable?: boolean; waiting: number; attention: number; sending: boolean; lastSync: string; device: Device; durable: boolean }): BandText | null {
  const sync = `Last sync ${s.lastSync}.`;
  const keep = s.durable ? '' : ' This browser cannot keep them through a reload: do not reload until they are sent.';
  if (!s.online) {
    return {
      tone: 'offline',
      title: s.waiting > 0 ? `Offline: ${actions(s.waiting)} waiting` : 'Offline',
      detail: `${sync} Keep working: what you tap is kept on this ${s.device} and sent in order when the connection is back.${keep}`,
    };
  }
  if (s.waiting > 0) {
    return s.sending
      ? { tone: 'sending', title: `Back online: sending ${actions(s.waiting)}…`, detail: `${sync} Each is applied once.` }
      : { tone: 'offline', title: `No connection to the server: ${actions(s.waiting)} waiting`, detail: `${sync} Trying again by itself.${keep}` };
  }
  if (s.reachable === false && s.attention === 0) {
    return {
      tone: 'offline',
      title: 'No connection to the server',
      detail: `${sync} Keep working: what you tap is kept on this ${s.device} and sent in order when the connection is back.`,
    };
  }
  if (s.attention > 0) {
    return {
      tone: 'attention',
      title: `${actions(s.attention)} ${s.attention === 1 ? 'needs' : 'need'} a look`,
      detail: 'Sent with a note, or refused by the server. Nothing was dropped.',
    };
  }
  return null;
}

export const STATUS_WORD = {
  queued: 'Waiting',
  sending: 'Sending…',
  done: 'Sent, with a note',
  conflict: 'Not sent',
  failed: 'Could not be sent',
} as const;

export const WAITING_TITLE = 'Saved on this device. Sent when the connection is back.';

/** The pay sheet while offline (docs/offline.md section 1: fiscal receipts stay online-only). */
export const OFFLINE_PAYMENT = {
  cashOnly: 'Offline: only cash can be recorded. Card, transfer, voucher and on account need the connection.',
  saved: 'Saved on this till. It is recorded when the connection is back.',
  /** Croatia, Serbia, Republika Srpska: the receipt is requested from the payment once it reaches the server. */
  fiscalAfterSync: 'The fiscal receipt is issued once the payment is recorded, after the sync.',
  /** FBiH and Brčko: the venue's certified device issues it, with or without the internet. */
  fiscalDevice: 'Ring the sale up on the fiscal device as usual: it works without the internet.',
  button: (amount: string) => `Save ${amount} cash · sent when back online`,
};

export const ONLINE_ONLY = 'Needs the connection';

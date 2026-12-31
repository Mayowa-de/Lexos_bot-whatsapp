export type WatchdogInput = {
  /** A finished WhatsApp login is saved. An unlinked bot waiting for a QR code is not "broken". */
  linked: boolean
  connected: boolean
  disconnectedForMs: number
  /** The bot stopped on purpose because another copy keeps taking the session. Restarting would only start a fight. */
  gaveUp: boolean
}

/** True when a linked bot has been offline long enough that restarting the whole process is the better fix. */
export function shouldRestartProcess(input: WatchdogInput, limitMs: number): boolean {
  return input.linked && !input.connected && !input.gaveUp && input.disconnectedForMs >= limitMs
}

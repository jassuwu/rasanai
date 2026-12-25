export const LIMITS = {
  frameBytes: 32 * 1024,
  valueBytes: 256 * 1024,
  stateBytes: 4 * 1024,
  stateKeys: 32,
  stateText: 500,
  messageText: 4000,
  roomPeople: 200,
  rooms: 1000,
  connections: 2000,
  connectionsPerAddress: 40,
  logLength: 500,
  logLists: 2000,
  listLength: 5000,
  storeKeys: 20_000,
  storeLists: 20_000,
  extraWorlds: 32,
  /** May a room remember what was said? */
  keepMessages: true as boolean,
  replyBytes: 1024 * 1024,
  dbBytes: 512 * 1024 * 1024,
  // What one address may use up in a day.
  addressWrites: 1500,
  addressBytes: 4e6,
  addressRows: 300_000,
  addressFrames: 1e6,
  // And all of them together, for a server that has a daily allowance itself. As good as no limit here.
  dayWrites: 1e12,
  dayRows: 1e12,
  dayFrames: 1e12,
  /** How much one world may grow in a day, so that it cannot crowd out the others. */
  worldDayBytes: 64 * 1024 * 1024,
}
export type Limits = typeof LIMITS

import type { Shot } from '../../../tools/shot'
/** The bare example world, for the same measurement. */
export default async (s: Shot) => { await s.begin(); await s.wait(2) }

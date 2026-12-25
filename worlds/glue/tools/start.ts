// Only the door: for load times.   bun tools/shot.ts glue worlds/glue/tools/start.ts --cold
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => { await s.wait(0.3); await s.snap('title'); await s.begin(); await s.wait(3); await s.snap('in') }

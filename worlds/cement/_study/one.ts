import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => { await s.eval(() => { (document.querySelector('.title') as HTMLElement).style.display = 'none' }); await s.begin(); await s.wait(1.6); await s.snap('one') }

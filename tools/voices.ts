// Cuts the parents' two takes into one conversation for the back seat, and a second file for getting home.
// Sources live in .ref/voices (not shipped). Run: bun tools/voices.ts
import { $ } from 'bun';
import { mkdirSync } from 'node:fs';
const src = '.ref/voices', out = 'public/worlds/backseat';
mkdirSync(out, { recursive: true });
type Line = [who: 'm' | 'f', from: number, to: number, after: number];
const drive: Line[] = [
  ['m', 0.05, 1.7, 0.9], ['f', 0.05, 2.45, 0.7], ['m', 2.3, 6.1, 14],
  ['m', 7.15, 11.75, 1.4], ['f', 3.05, 5.95, 19],
  ['m', 12.68, 16.45, 1.1], ['f', 6.38, 9.7, 1.6], ['m', 16.54, 17.9, 23],
  ['m', 18.55, 21.75, 0.8], ['f', 10.1, 12.1, 21],
  ['m', 21.96, 24.9, 1.2], ['f', 12.46, 15.75, 0.9], ['m', 25.0, 26.95, 26],
  ['m', 27.86, 29.35, 1.8], ['f', 16.05, 18.1, 24],
  ['m', 29.95, 31.7, 0.7], ['f', 18.54, 21.6, 1.3], ['m', 31.82, 34.7, 1.5], ['f', 21.96, 23.1, 12],
];
const home: Line[] = [
  ['m', 35.06, 38.3, 5], ['f', 23.48, 25.6, 4], ['m', 38.52, 42, 1.2], ['f', 26.05, 28.96, 1],
];
async function cut(lines: Line[], file: string) {
  let t = 0.5; const parts: string[] = [], names: string[] = [];
  lines.forEach(([who, a, b, after], i) => {
    const len = b - a, input = who === 'm' ? 0 : 1, ms = Math.round(t * 1000);
    parts.push(`[${input}:a]atrim=${a}:${b},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${(len - 0.08).toFixed(3)}:d=0.08,pan=stereo|c0=${who === 'm' ? '0.85*c0|c1=0.5*c0' : '0.5*c0|c1=0.85*c0'},adelay=${ms}|${ms}[l${i}]`);
    names.push(`[l${i}]`); t += len + after;
  });
  const graph = `${parts.join(';')};${names.join('')}amix=inputs=${names.length}:normalize=0:duration=longest,apad=pad_dur=1,alimiter=limit=0.9[o]`;
  await $`ffmpeg -v error -y -i ${src}/mother.mp3 -i ${src}/father.mp3 -filter_complex ${graph} -map [o] -c:a aac -b:a 96k ${file}`;
  console.log(file, `${t.toFixed(1)} s`);
}
await Promise.all([cut(drive, `${out}/voices.m4a`), cut(home, `${out}/voices-home.m4a`)]);

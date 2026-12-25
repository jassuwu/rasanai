import { everything } from './bake.ts'

const post = self.postMessage.bind(self) as (m: unknown, give?: Transferable[]) => void
self.onmessage = (e: MessageEvent<number>) => {
  for (const [name, raw] of everything(e.data)) post([name, raw], raw.channels.map((c) => c.buffer))
  self.close()
}

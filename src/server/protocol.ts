// Wire format shared by server and client. The client imports types only.

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json }
export type State = { [k: string]: any }
export interface PeerData { id: string; state: State; joined: number }
export interface LogEntry { id: number; at: number; from: string; msg: any }
export interface Entry { id: number; at: number; from: string; value: any }

export type ClientFrame =
  | { t: 'hello'; world: string; room?: string; auto?: boolean; cap?: number; secret: string; state?: State }
  | { t: 's'; s: State }
  | { t: 'm'; m: unknown; keep?: boolean }
  | { t: 'log'; r: number; since?: number; limit?: number }
  | { t: 'ping'; c: number }
  | { t: 'hide'; v: boolean }

export type ServerFrame =
  | { t: 'welcome'; room: string; me: string; now: number; peers: PeerData[] }
  | { t: 'sync'; peers: PeerData[] }
  | { t: 'join'; p: PeerData }
  | { t: 'leave'; id: string }
  | { t: 'd'; s: Record<string, State> }
  | { t: 'm'; from: string; at: number; m: any }
  | { t: 'log'; r: number; entries: LogEntry[] }
  | { t: 'pong'; c: number; now: number }
  | { t: 'full' }

export interface StoreRequest {
  world: string
  secret: string
  op: 'get' | 'put' | 'append' | 'list' | 'claim'
  key?: string
  list?: string
  value?: unknown
  limit?: number
  before?: number
  since?: number
}

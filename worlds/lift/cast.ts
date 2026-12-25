import type { PersonId } from '@core/people'

/** What somebody has with them, and so why they are here. */
export type Kit = 'phone' | 'headphones' | 'balloon' | 'box' | 'duck' | 'cake' | 'lanyard' | 'none'
export interface Role { who: string; kit: Kit; to?: number; habit: Habit }
/** What they do with their eyes and hands when nothing happens. */
export interface Habit { numbers: number; phone: number; floor: number; glance: number; ahead: number; nerves: number; clip?: 'nervous' | 'waiting' | 'waitingB' | 'standF' | 'standC' }

const h = (numbers: number, phone: number, floor: number, glance: number, ahead: number, nerves: number, clip?: Habit['clip']): Habit => ({ numbers, phone, floor, glance, ahead, nerves, clip })

/** Bodies are cast from whoever @core/people has; roles are ours. */
export const ROLES: Record<string, Omit<Role, 'who'>> = {
  // on the way to six, and dreading it
  balloon: { kit: 'balloon', to: 7, habit: h(4, 0, 2, 2, 3, 0.7) },
  // it leaks
  headphones: { kit: 'headphones', habit: h(1, 0, 3, 0.7, 5, 0.1) },
  // last day; everything from the desk fits in one box
  box: { kit: 'box', to: 1, habit: h(2, 0, 5, 1.4, 3, 0.3) },
  // says he is going to seven
  duck: { kit: 'duck', to: 9, habit: h(5, 0, 1, 1.5, 2, 0.4) },
  phone: { kit: 'phone', habit: h(0.6, 8, 0, 0.6, 0.6, 0.2) },
  // interview at ten, saying the first sentence over and over
  rehearsing: { kit: 'lanyard', habit: h(3, 0, 3, 1, 5, 1) },
  // fell out with somebody on three this morning
  curious: { kit: 'none', habit: h(2, 0, 1, 5, 3, 0.2) },
  cake: { kit: 'cake', to: 7, habit: h(3, 0, 3, 1.6, 3, 0.5) },
}
export type RoleId = keyof typeof ROLES
export const visitorHabit: Habit = h(1, 0, 1, 1, 1, 0.2)
export type { PersonId }

import type { Iris } from './iris.ts'

/** Who is in the box. `src` is a folder in Microsoft Rocketbox (MIT), `tex` its texture prefix. */
export interface Role {
  id: string
  src: string
  tex: string
  sex: 'f' | 'm'
  age: number
  look: string
  /** 2k head maps, for people seen from very close */
  hero?: boolean
  /** skin tone in Lab the head's cheek is moved to; leave out to keep the scan's own */
  tone?: [L: number, a: number, b: number]
  /** hair colour in Lab; left out, only loose hair is matched to the hair painted on the scalp */
  hair?: [L: number, a: number, b: number]
  /** eye colour, dark brown unless said */
  iris?: Iris
  /** which limbs show skin in the body texture, besides the hands */
  bare?: ('forearm' | 'upperarm' | 'chest' | 'calf' | 'foot' | 'thigh')[]
  /** blond or white hair, which would otherwise pass for skin */
  fair?: boolean
}

export const cast: Role[] = [
  { id: 'nila', src: 'Adults/Female_Adult_08', tex: 'f008', sex: 'f', age: 24, look: 'long dark hair, grey t-shirt, jeans', hero: true, tone: [58, 16, 27], bare: ['forearm', 'upperarm'] },
  { id: 'dev', iris: 'brown', src: 'Professions/Business_Male_05', tex: 'm016', sex: 'm', age: 32, look: 'dark checked suit, violet shirt, black tie', hero: true },
  { id: 'kabir', src: 'Adults/Male_Adult_15', tex: 'm204', sex: 'm', age: 38, look: 'white kurta, embroidered cap, beard, sandals', hero: true, bare: ['foot'] },
  { id: 'amma', src: 'Adults/Female_Adult_09', tex: 'f009', sex: 'f', age: 43, look: 'dark hair tied back, long brown cardigan, black trousers', hero: true, hair: [8, 2.5, 3.5], tone: [57, 16, 27], bare: ['chest', 'foot'] },
  { id: 'appa', src: 'Adults/Male_Adult_14', tex: 'm012', sex: 'm', age: 55, look: 'receding dark hair, grey shirt, khaki trousers', hero: true, hair: [10, 1.5, 3], tone: [50, 16.5, 27] },
  { id: 'meera', iris: 'brown', src: 'Adults/Female_Adult_11', tex: 'f011', sex: 'f', age: 29, look: 'dark hair up, brown knit dress, boots', hero: true, bare: ['chest', 'calf'] },
  { id: 'arjun', src: 'Professions/Business_Male_06', tex: 'm025', sex: 'm', age: 27, look: 'short dark hair, white shirt, black trousers', hero: true, tone: [56, 16, 28] },
  { id: 'asha', src: 'Professions/Business_Female_04', tex: 'f020', sex: 'f', age: 31, look: 'hair tied back, pinstripe trouser suit', tone: [60, 15, 27], bare: ['chest'] },
  { id: 'farah', iris: 'hazel', src: 'Adults/Female_Adult_06', tex: 'f202', sex: 'f', age: 34, look: 'white headscarf, olive kurta and trousers', bare: ['foot'] },
  { id: 'kavya', src: 'Adults/Female_Adult_02', tex: 'f002', sex: 'f', age: 46, look: 'dark ponytail, cream jumper, denim skirt', tone: [61, 15, 26], bare: ['calf', 'foot'] },
  { id: 'june', iris: 'hazel', src: 'Adults/Female_Party_02', tex: 'f022', sex: 'f', age: 25, look: 'big curly hair, patterned top, black skirt', bare: ['forearm', 'upperarm', 'thigh', 'calf', 'foot'] },
  { id: 'tara', src: 'Adults/Female_Adult_03', tex: 'f003', sex: 'f', age: 22, look: 'black layered hair, violet top, black trousers', bare: ['forearm', 'upperarm', 'chest', 'foot'] },
  { id: 'ines', src: 'Professions/Business_Female_01', tex: 'f014', sex: 'f', age: 36, look: 'short black hair, black trouser suit, white shirt', bare: ['foot'] },
  { id: 'helen', src: 'Professions/Business_Female_02', tex: 'f015', sex: 'f', age: 56, look: 'grey-blonde bob, glasses, wine tweed jacket', iris: 'grey', fair: true },
  { id: 'mei', src: 'Adults/Female_Adult_05', tex: 'f005', sex: 'f', age: 33, look: 'black bob, pale pink jacket, jeans', bare: ['foot'] },
  { id: 'imran', iris: 'brown', src: 'Adults/Male_Adult_17', tex: 'm022', sex: 'm', age: 23, look: 'dark cap, blue and white track top, jeans' },
  { id: 'rohan', src: 'Adults/Male_Adult_02', tex: 'm003', sex: 'm', age: 30, look: 'dark hair, oatmeal v-neck jumper, black trousers', tone: [58, 15, 27] },
  { id: 'gopal', src: 'Professions/Business_Male_07', tex: 'm018', sex: 'm', age: 52, look: 'bald, heavy, white shirt and striped tie, jeans', tone: [53, 16, 26] },
  { id: 'thomas', src: 'Adults/Male_Adult_03', tex: 'm004', sex: 'm', age: 63, look: 'white hair, tweed blazer, wine shirt', iris: 'blue', fair: true },
  { id: 'kofi', src: 'Adults/Male_Adult_12', tex: 'm007', sex: 'm', age: 28, look: 'close-cropped hair, denim jacket, pale jeans' },
  { id: 'ken', src: 'Adults/Male_Adult_10', tex: 'm024', sex: 'm', age: 26, look: 'spiky black hair, dark red track top' },
  { id: 'ravi', src: 'Adults/Male_Adult_20', tex: 'm027', sex: 'm', age: 35, look: 'short dark hair, brown hoodie, jeans', tone: [54, 16, 27], bare: ['forearm'] },
  { id: 'zoya', src: 'Children/Female_Child_02', tex: 'cf011', sex: 'f', age: 11, look: 'wine headscarf, green kurta and trousers', bare: ['foot'] },
  { id: 'aman', src: 'Children/Male_Child_01', tex: 'cm001', sex: 'm', age: 9, look: 'short dark hair, blue sweatshirt, jeans', tone: [59, 15, 26] },
]

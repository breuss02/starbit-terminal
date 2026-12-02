/* Pets: the reward for finishing a plan. When the roadmap's plan goes from
   "some boxes open" to "every box ticked", a pet hatches. It is one of the
   animals of a biome the journey passed through (longer plans travel through
   more biomes; longer ones can also bring home lake and ocean pets), and
   longer journeys roll rarer variants: tinted, shiny,
   glowing, golden. Pets live in globalState, so the yard is the same in every
   workspace; the webview names them and shows them off in the pet yard. */

import * as vscode from 'vscode';
import type { PlanPayload } from './plan';

export type Rarity = 'common' | 'tinted' | 'shiny' | 'glow' | 'golden';

export interface Pet {
  id: string;
  species: string;
  biome: string;
  rarity: Rarity;
  /** 0..1: which tint a tinted / shiny pet got. */
  hue: number;
  name: string;
  /** false until the user has seen it hatch and named it. */
  named: boolean;
  /** the plan it was earned on */
  plan: { title: string; rel: string; steps: number };
  at: number;
}

interface Store {
  pets: Pet[];
  /** plan keys seen with boxes still open (a plan must be seen unfinished to pay out) */
  seen: string[];
  /** plan keys that already paid out */
  awarded: string[];
}

const KEY = 'starbit.pets';
const MAX_KEYS = 300;
/** A plan needs this many checkbox steps to earn a pet. */
export const MIN_STEPS = 3;

/** Which animals live in which biome (matches roadmap-art.js). */
export const SPECIES: Record<string, string[]> = {
  meadow: ['rabbit', 'butterfly'],
  forest: ['fox', 'bird'],
  autumn: ['hedgehog', 'squirrel'],
  coast: ['crab', 'gull'],
  desert: ['lizard', 'fennec'],
  snow: ['penguin', 'hare'],
  lake: ['duck', 'koi'],
  ocean: ['turtle', 'dolphin']
};

/** Where a journey's pet can come from: the biomes it crossed, plus the island's
    lakes (8+ steps) and the open ocean (20+ steps). */
export function habitatsFor(steps: number): string[] {
  const out = biomesFor(steps);
  if (steps >= 8) out.push('lake');
  if (steps >= 20) out.push('ocean');
  return out;
}

/** The biomes a plan of `steps` steps walks through (mirrors Art.biomesFor). */
export function biomesFor(steps: number): string[] {
  if (steps <= 5) return ['meadow'];
  if (steps <= 10) return ['meadow', 'forest'];
  if (steps <= 16) return ['meadow', 'forest', 'coast'];
  if (steps <= 22) return ['meadow', 'forest', 'coast', 'desert'];
  if (steps <= 30) return ['meadow', 'forest', 'coast', 'desert', 'snow'];
  return ['meadow', 'forest', 'autumn', 'coast', 'desert', 'snow'];
}

/** Odds (percent) of each rarity, by journey length. */
export function rarityOdds(steps: number): [Rarity, number][] {
  if (steps < 8) return [['common', 70], ['tinted', 25], ['shiny', 5], ['glow', 0], ['golden', 0]];
  if (steps < 16) return [['common', 45], ['tinted', 35], ['shiny', 15], ['glow', 5], ['golden', 0]];
  if (steps < 30) return [['common', 25], ['tinted', 35], ['shiny', 25], ['glow', 12], ['golden', 3]];
  return [['common', 10], ['tinted', 30], ['shiny', 30], ['glow', 20], ['golden', 10]];
}

/** Pure: roll a new pet. `owned` = pets already in the yard (an unvisited biome is favoured). */
export function rollPet(steps: number, owned: Pet[], rnd: () => number = Math.random): Omit<Pet, 'id' | 'name' | 'named' | 'plan' | 'at'> {
  const route = habitatsFor(steps);
  const have = new Set(owned.map((p) => p.biome));
  const fresh = route.filter((b) => !have.has(b));
  // most of the time a journey through a locked biome brings its first resident home
  const pool = fresh.length && rnd() < 0.6 ? fresh : route;
  const biome = pool[Math.floor(rnd() * pool.length)];
  const kinds = SPECIES[biome];
  const species = kinds[Math.floor(rnd() * kinds.length)];
  let r = rnd() * 100;
  let rarity: Rarity = 'common';
  for (const [k, w] of rarityOdds(steps)) {
    if (r < w) {
      rarity = k;
      break;
    }
    r -= w;
  }
  return { species, biome, rarity, hue: Math.round(rnd() * 1000) / 1000 };
}

function planKey(folder: string, p: PlanPayload): string | null {
  if (!p.plan || !p.rel) return null;
  return folder + '|' + p.rel + '|' + p.plan.title;
}

function count(p: PlanPayload): { done: number; total: number } {
  let done = 0;
  let total = 0;
  if (p.plan?.checkboxes) {
    for (const ph of p.plan.phases) {
      for (const s of ph.steps) {
        total++;
        if (s.state === 'done') done++;
      }
    }
  }
  return { done, total };
}

export class PetStore {
  constructor(private readonly context: vscode.ExtensionContext) {}

  private load(): Store {
    const s = this.context.globalState.get<Partial<Store>>(KEY, {});
    return {
      pets: Array.isArray(s.pets) ? s.pets : [],
      seen: Array.isArray(s.seen) ? s.seen : [],
      awarded: Array.isArray(s.awarded) ? s.awarded : []
    };
  }

  private save(s: Store): void {
    s.seen = s.seen.slice(-MAX_KEYS);
    s.awarded = s.awarded.slice(-MAX_KEYS);
    void this.context.globalState.update(KEY, s);
  }

  pets(): Pet[] {
    return this.load().pets;
  }

  /** Look at a freshly parsed plan; returns the new pet when it has just been finished. */
  observe(p: PlanPayload): Pet | null {
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri.toString() ?? '';
    const key = planKey(folder, p);
    if (!key || !p.plan) return null;
    const { done, total } = count(p);
    if (total < MIN_STEPS) return null;
    const s = this.load();
    if (done < total) {
      if (!s.seen.includes(key)) {
        s.seen.push(key);
        this.save(s);
      }
      return null;
    }
    // finished: pays out once, and only for a plan we watched being worked on
    if (!s.seen.includes(key) || s.awarded.includes(key)) return null;
    const pet: Pet = {
      ...rollPet(total, s.pets),
      id: Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
      name: '',
      named: false,
      plan: { title: p.plan.title.slice(0, 120), rel: p.rel ?? '', steps: total },
      at: Date.now()
    };
    s.pets.push(pet);
    s.awarded.push(key);
    s.seen = s.seen.filter((k) => k !== key);
    this.save(s);
    return pet;
  }

  rename(id: string, name: string): Pet[] {
    const s = this.load();
    const pet = s.pets.find((x) => x.id === id);
    if (pet) {
      pet.name = name.replace(/\s+/g, ' ').trim().slice(0, 24) || pet.name;
      pet.named = true;
      this.save(s);
    }
    return s.pets;
  }

  /** Let a pet go (from the yard's card, after a confirm in the webview). */
  release(id: string): Pet[] {
    const s = this.load();
    s.pets = s.pets.filter((x) => x.id !== id);
    this.save(s);
    return s.pets;
  }
}

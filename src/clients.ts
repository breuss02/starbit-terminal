/* Who a deck is talking to. StarBit's page can be open more than once: the
   panel in VS Code, and copies of it on MasterControlProgram's desk. They all
   show the same terminals and Claude sessions; each has its own active tab,
   scroll position and unsent text. */

/** The panel in VS Code. A copy has the id Master Control gave it, such as v7. */
export const PANEL = '';

export interface Clients {
  to(client: string, message: object): void;
  /** Everyone but this one. */
  others(client: string, message: object): void;
  /** Only the copies there are now. */
  copies(): string[];
}

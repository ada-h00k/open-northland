import { defineComponent } from '../../ecs/world.js';

/** What a {@link HomeTax} bar holds when the home's next unit is due. */
export const FULL_HOME_TAX = 10_000_000;

/** The tax a home gathers from its working families (`TribeType.homeTax`), from the first one that pays on. */
export const HomeTax = defineComponent<{
  /** The families that pay now. */
  payers: number;
  /** Of {@link FULL_HOME_TAX}. Stands still while a unit lies in the home. */
  filled: number;
}>('HomeTax', 'economy');

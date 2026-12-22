/** Every reason the rules give for refusing an order. Shown to the player, so short and plain. */
const allies = (n: number) => `${n} ${n === 1 ? 'ally' : 'allies'}`;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export const MSG = {
  // any order
  invalidOrder: 'Invalid order.',
  gameOver: 'The game is over.',
  unknownNation: 'No such nation.',
  ownNation: 'That is your own nation.',
  yourNationFallen: 'Your nation has been eliminated.',
  theirNationFallen: 'That nation has been eliminated.',
  unknownOrder: 'Unknown order.',

  // the market
  badMarketOrder: 'Goods are traded in lots of 10, at most 500 at a time.',
  cantSellThatMuch: "You haven't that much to sell.",

  // diplomacy
  alreadyAtWar: 'Already at war.',
  noTreatyToEnd: 'There is no treaty to end.',
  unknownProposal: 'Unknown proposal.',
  notAtWar: 'You are not at war.',
  passageOnlyInPeace: 'Passage can only be proposed in peace.',
  noAllianceNow: "An alliance can't be proposed now.",
  noTradeWithEnemy: 'No trading with an enemy.',
  allyCap: (n: number) => `You may have at most ${allies(n)}.`,
  allyCapOther: (n: number) => `One of you already has ${allies(n)}.`,
  badTradeTerms: 'Invalid trade terms.',
  cantGiveThatMuch: "You haven't that much to give.",
  alreadyProposed: 'You have already made that proposal.',
  proposalMissing: 'No such proposal.',
  proposalDeclined: 'That proposal was already declined.',
  proposalExpired: 'That proposal has expired.',
  proposalNoLongerFits: 'That proposal no longer fits.',
  tradeUnaffordable: 'One of you can no longer afford it.',

  // armies and provinces
  unknownProvince: 'No such province.',
  notYourProvince: 'That province is not yours.',
  unknownBuilding: 'No such building.',
  alreadyBuilt: 'Already built there.',
  alreadyBuilding: 'That province is already building.',
  cantAfford: "You can't afford that.",
  unknownUnit: 'No such unit type.',
  buildingMissing: 'The province lacks the building needed.',
  alreadyRecruiting: 'That province is already recruiting.',
  armyNotYours: 'No such army, or not yours.',
  armyInBattle: 'The army is in battle.',
  noRoute: 'There is no way there.',
  noAccess: 'No access to their land. Declare war or ask for passage.',
  alreadyThere: 'The army is already there.',
  mergeApart: 'Armies must stand still in the same province.',
  badUnitCount: 'Invalid number of units.',
  armyMustStand: 'The army must stand still.',
  noTrack: 'There is no track there.',
  notMarching: 'The army is not marching.',
  alreadyUnderway: 'The army is already on its way there.',
  notCoastal: 'Only a coastal province can have a harbour.',
  shipsCannotMarch: 'Ships can only sail.',
  noShips: 'The army has no ships.',
  notEnoughShips: 'Not enough ships: one ship carries 10 units.',
  notInPort: 'The army must stand in a coastal province.',
  cantSailThere: "The ships can't sail there.",
  cantBombard: 'Pick an enemy coast on the same sea within 300 km.',
  noEngineers: 'The army has no engineers.',
  cantDigHere: "Field works can only be dug in your own or an ally's province.",
  alreadyDugIn: 'The province already has field works.',
  alreadyPaved: 'That track is already a road.',

  // statecraft
  taxRange: (max: number) => `Tax must be a whole number from 0 to ${max}%.`,
  spendingRange: (min: number, max: number) => `Spending must be a whole number from ${min} to ${max}%.`,
  budgetSum: 'The budget must have four items adding up to 100%.',
  unknownGovernment: 'Unknown form of government.',
  sameGovernment: 'The country already has that government.',
  reformWait: (n: number) => `The next reform can be made in ${days(n)}.`,
  reformInfluence: (cost: number) => `Not enough influence (the reform costs ${cost}).`,
} as const;

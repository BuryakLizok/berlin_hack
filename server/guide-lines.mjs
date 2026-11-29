export const guideLines = Object.freeze({
  hello: 'Hello! I’m Vesper. What shall we bring into the cave?',
  help: 'Tell me what to draw. Try “draw a banana”.',
  greeting: 'Hmm. I need something to cross this abyss, and something for the beetle on the other side. What could you spawn for me?',
  darkGreeting:
    'That red crack is all I can see. Can you summon a torch or a flashlight? Then we can cross this abyss.',
  litGreeting: 'There’s our light. Now, what could we use to cross this abyss?',
  bananaReady: 'A banana! Turn it sideways and pin it over the gap. I think I can land on that.',
  askLight: 'Could you draw me a torch? Or a flashlight to see the far bank?',
  askBridge: 'That ledge is a long way off. Could you draw me a plank?',
  askStep: 'I wonder if a banana would hold my weight. Could you spawn one?',
  placeStep: 'Could you drag that drawing over the gap? I can jump onto it from here.',
  pinStep: 'Pin that drawing in midair for me. It could be my next stepping stone!',
  askWeapon: 'That beetle is guarding my flag. Could you spawn a fire wand?',
  askRock: 'Have you got a rock for me? We can pick it up and throw it again.',
  equip: 'There’s my weapon! Bring me close enough to pick it up.',
  equipAgain: 'I can carry that weapon if you help me reach the handle.',
  unpinWeapon: 'My weapon is pinned in place. Could you unpin it so I can pick it up?',
  attack: 'Aim at the beetle. I’ve got a clear shot from here!',
  swordAttack: 'Wait for the beetle to come close, then swing my sword!',
  flag: 'The beetle’s down! Take me to the flag.',
  guarded: 'The flag is guarded. Help me equip a weapon and fight the beetle.',
  caught: 'The beetle caught me! Let’s dodge its lunge and try again.',
  flagAgain: 'See that banner on the far bank? Walk me over to touch it.',
  listening: 'Name one object. Tell me its shape or color, too.',
  confirm: 'Shall I draw that? Say yes, or name another object.',
  ready: 'There it is! Drag it into place, then help me across.',
  torch: 'A torch! Drag it to the edge so we can see where to jump.',
  flashlight: 'A flashlight! Drag it into place and point the beam across the gap.',
  restart: 'Back at the cave entrance! What shall we draw this time?',
  slipped: 'Back on this bank. Shall we try a different spot for that drawing?',
  firstFall: 'That’s a long way down! What could I stand on halfway across?',
  missed: 'Let’s move a drawing closer to this bank so I can jump onto it.',
  victory: 'I reached the flag!',
  breakfast: 'A breakfast bridge! What food could carry me across?',
});

export function confirmationLine(name, cached) {
  const offer = cached ? `Shall I bring back the ${name}?` : `Shall I draw the ${name}?`;
  return offer + ' Say yes, or name another object.';
}

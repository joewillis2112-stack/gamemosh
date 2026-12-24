// The Long Dusk: everything it says.
export const NAMES = ['Ada', 'Moss', 'Wren', 'Tobias', 'June', 'Ike', 'Pell', 'Nan', 'Otis', 'Fern', 'Gus', 'Marlow'];
export const STOPS = [
  { at: 0, name: "Harrow's Lamp", pic: 'camp', kind: 'town', pal: 'dusk', say: 'The sun stopped halfway down in spring. Nobody has said so out loud. They gave you the last flame and a wagon to put it in.' },
  { at: 160, name: 'The Sallow', pic: 'river', kind: 'river', pal: 'dusk', say: 'A wide brown river, in no hurry, carrying somebody else\'s chair.' },
  { at: 320, name: 'Candlewick', pic: 'town', kind: 'town', pal: 'dusk', say: 'Six houses and nine opinions. They have oil. They know what it is worth.' },
  { at: 460, name: 'The Hush', pic: 'woods', kind: 'wild', pal: 'woods', say: 'The trees here grew up without daylight and hold it against you.' },
  { at: 620, name: 'Bone Table', pic: 'salt', kind: 'wild', pal: 'salt', say: 'Salt to the edge of the world. Something with horns got this far and no farther.' },
  { at: 780, name: 'The Drowned Mile', pic: 'marsh', kind: 'river', pal: 'marsh', say: 'It is four miles. The one who named it only counted the first.' },
  { at: 920, name: 'Last Ember', pic: 'town', kind: 'town', pal: 'late', say: 'The last town. They charge like it.' },
  { at: 1050, name: "Widow's Stair", pic: 'snow', kind: 'wild', pal: 'snow', say: 'The pass. Snow comes sideways here, to save time.' },
  { at: 1200, name: "Land's End", pic: 'lighthouse', kind: 'end', pal: 'late', say: 'The lighthouse. Dark, tall, and exactly where they said. You are almost offended.' },
];
export const ILLS = [['the shivers', 5, 6], ['bad mushrooms', 7, 4], ['lamp-lung', 6, 7], ['a turned ankle', 3, 6], ['a fever', 8, 5], ['the long stares', 4, 7]];
// Events: [weight, where or null, text, what it does]. {a} and {b} are two of the crew. What: numbers added to the stores;
// hurt/heal a named one; ill; day (days lost); miles. A list instead is a choice: [label, chance it goes well, good, bad].
export const EVENTS = [
  [9, null, 'A wheel gives out with a noise like a laugh.', { wheel: 1 }],
  [6, null, '{a} eats a mushroom that had been watching {b} all morning.', { ill: 1 }],
  [7, null, '{a} has the shivers and says it is just the wind. There is no wind.', { ill: 0 }],
  [4, null, '{a} walks beside the wagon to think, and thinks {a}self into a ditch.', { ill: 3 }],
  [5, null, 'Fog like wet wool. You cover half the ground and none of the conversation.', { miles: -9 }],
  [5, null, 'Rain finds the one hole in the canvas, and then the flour.', { food: -22 }],
  [5, null, 'The oil cask has been weeping quietly since Tuesday.', { oil: -9 }],
  [5, null, '{a} tells the story about the goat again. Somehow it helps.', { healAll: 6 }],
  [5, null, 'Wild onions, a whole hill of them. The wagon is full. The air is full.', { food: 30 }],
  [4, null, '{a} falls asleep against the lantern and dreams about noon.', { heal: 22 }],
  [4, null, 'An empty wagon, a set table, warm tea. You drink the tea.', { food: 18, oil: 6 }],
  [3, null, 'Crows follow you for three days. One of them says a name. It is nobody\'s.', {}],
  [3, null, 'A man going the other way says the lighthouse is closed. He has no lantern. You give him a light.', { oil: -3, healAll: 5 }],
  [3, null, '{a} and {b} are not speaking. The mules are thrilled.', { miles: 5 }],
  [3, null, 'You find a good wheel by the road, and nothing at all to explain it.', { parts: 1 }],
  [6, null, 'Regret, the left mule, sits down. This is a statement.', [['Offer food', .9, 'Negotiations conclude. It cost you a sack of oats and some dignity.', { food: -12 }, 'She eats it sitting down.', { food: -12, day: 1 }], ['Wait it out', .5, 'By evening she forgets why she was angry. You do not.', { miles: -10 }, 'She remembers. A whole day goes by.', { day: 1 }]]],
  [7, 'dark', 'Eyes at the edge of the light. More than two. More than ten.', [['Turn up the flame', .95, 'The dark steps back, politely, and keeps going.', { oil: -8 }, 'One of them does not mind the light. {a} is bitten.', { oil: -8, hurt: 26 }], ['Throw them food', .8, 'They take it gently. That is somehow worse.', { food: -25 }, 'They take the food, and then the argument to {a}.', { food: -25, hurt: 24 }], ['Run', .45, 'The mules have never liked you more.', { miles: 12 }, '{a} falls behind, and catches up, limping.', { hurt: 34 }]]],
  [5, 'dark', 'Someone has been in the wagon. They folded the blankets afterward.', { food: -28, coin: -8 }],
  [5, null, 'A tinker with one eye and forty pots wants 6 coins for something in a jar.', [['Buy the jar', .7, 'It is medicine. The label says so, in pencil.', { coin: -6, meds: 1 }, 'It is a very old pickle. {a} eats it and feels better.', { coin: -6, heal: 14 }], ['Keep walking', 1, 'He waves with one of the pots.', {}]]],
  [4, null, 'A child sells maps drawn from memory. This one has a shortcut and a dragon.', [['Take the shortcut', .6, 'No dragon. You are all a little disappointed, twenty miles sooner.', { miles: 22 }, 'It was not a shortcut. The dragon was a goose. {a} fought it.', { day: 2, hurt: 12 }], ['Keep to the road', 1, 'The road is dull, and that is what it is for.', {}]]],
  [5, 'woods', 'The path has moved. {a} swears it was behind that tree, and the tree looks guilty.', { day: 1 }],
  [5, 'woods', 'Something in the branches is copying {b}\'s laugh. It is getting better at it.', { hurtAll: 4 }],
  [5, 'woods', 'Fallen fir, dry as paper. You burn pitch instead of oil for two nights.', { oil: 7 }],
  [6, 'salt', 'A lake, trees, a man waving. Then salt, salt, and nobody.', { day: 1, hurtAll: 3 }],
  [5, 'salt', 'The mules lick the ground for an hour and nothing you say reaches them.', { miles: -8 }],
  [6, 'marsh', 'Little lights over the water. They want you to follow. {a} would like to.', [['Follow', .4, 'They lead you to a dry road and go out, one by one, like a favour.', { miles: 20 }, 'They lead you to more water.', { day: 1, food: -20 }], ['Do not follow', 1, 'They look hurt. You did not know lights could.', {}]]],
  [5, 'marsh', 'Everything is damp. The bread is damp. {a} is damp and coughing.', { ill: 2, food: -10 }],
  [7, 'snow', 'The snow starts and forgets how to stop. You sit in the wagon and get to know each other\'s knees.', { day: 1, hurtAll: 5 }],
  [5, 'snow', 'A shelf of snow lets go above you.', [['Drive hard', .6, 'It lands exactly where you were. You name the spot after {a}.', { miles: 8 }, 'It takes a wheel and most of {a}\'s good mood.', { wheel: 1, hurt: 15 }], ['Stop the wagon', .7, 'It lands exactly where you would have been.', {}, 'It buries the food. You find most of it.', { food: -30 }]]],
];
// Who's behind each counter: a name, and what they say on greeting, on a sale, on a look at your purse, and to a sixth look round.
export const KEEPERS = { 0: { name: 'Harrow', voice: ['am_onyx', .92, .94], face: { h: 77, dark: false, hat: 'none', hair: 'bald', beard: 'full', extra: 'specs', hc: 1, coat: 1, jaw: 0 }, hello: 'Buy it here or wish you had.', sold: ['That is the good oil. It is all the good oil.', 'Sensible. You will still regret it.', 'I had one of those. It ran off.'], poor: 'Looking is free. For now.', bye: 'Do not look back. It is bad for trade.' },
  2: { name: 'Mrs Tallow', voice: ['bf_emma', .95, .96], face: { h: 41, dark: true, hat: 'bonnet', hair: 'long', beard: 'none', extra: 'specs', hc: 0, coat: 0, jaw: 1 }, hello: 'Six houses, one shop. Me.', sold: ['I will wrap it. I will not wrap it well.', 'Everybody buys food. Nobody buys manners.', 'Good choice. My only one, too.'], poor: 'Come back when you jingle.', bye: 'Mind the woods. They mind you.' },
  6: { name: 'Dov', voice: ['bm_fable', 1, .97], face: { h: 19, dark: false, hat: 'cap', hair: 'short', beard: 'tache', extra: 'pipe', hc: 0, coat: 2, jaw: 2 }, hello: 'No refunds. No sunsets either.', sold: ['That was the last one. They are all the last one.', 'You are going UP there? With that wagon?', 'I will tell your story. Badly.'], poor: 'I take coins. Not hope.', bye: 'Nobody comes back to complain. Think about that.' } };
// What they say aloud: pixel/speak.py makes the voices (voice, speed, pitch).
export const SPOKEN = Object.values(KEEPERS).flatMap(k => [k.hello, ...k.sold, k.poor, k.bye].map(w => [w, ...k.voice]));
// What the crew say while you dawdle in town.
export const WAITING = ['{a} is sitting on the wagon, meaningfully.', 'The mules are watching you decide.', '{a} says the sun is not getting any more set.', '{a} has made a friend. It is a chicken.', 'Anything else? {a} has asked twice.'];
// Said at the stone, by someone still here.
export const MOURN = ['{m} says a few words. Then fewer.', '{m} packs {c}\'s cup, and will not say why.', '{m} asks who gets the blanket, and is sorry at once.', '{m} hums the song {c} always got wrong.', 'The mules stand very still. {m} thanks them.'];
// Where everything is on the map (192 wide), and how to draw it.
export const MAP = [[14, 40], [36, 27], [58, 41], [77, 22], [98, 37], [118, 46], [138, 31], [153, 14], [173, 31]];
export const PLACES = { town: ['....0....', '...000.0.', '..000000.', '.0000000.', '..0...0..', '..0.0.0..', '..0.0.0..'], river: ['.00...00.', '0..000..0', '.........', '.00...00.', '0..000..0'], wild0: ['....0....', '...000...', '..00000..', '...000...', '..00000..', '.0000000.', '....0....'], wild1: ['0.......0', '00.....00', '.0000000.', '..0.0.0..', '..00000..', '...000...', '...0.0...'], wild2: ['....0....', '...000...', '..00.00..', '.00..000.', '.0..00.00', '00.00...0'], end: ['....0....', '0.00000.0', '....0....', '...000...', '...0.0...', '...000...', '..0...0..', '..00000..'] };
export const EPITAPHS = ['Right about the weather.', 'Owed me four coins.', 'Went to check a noise.', 'Would hate this stone.', 'Loved, by the mules.', 'Said it was nothing.', 'Finally out of the wind.', 'Told the goat story well.'];
export const RUMOURS = ['"Keep the flame bright in the woods. Not for you. For them."', '"Mules know the depth of a river. They just never say."', '"Glow-moths fly when the air is still. Their wings are half oil."', '"It gets darker the longer you take. The sun is sinking. Slowly, but it is."', '"My cousin reached the lighthouse. He says bring oil. He says it twice."', '"Rest is cheap. Funerals are not."'];

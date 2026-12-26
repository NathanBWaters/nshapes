# Learning the Set, and the Shop: the design

What players told us: they followed the demo's orders without noticing that it was teaching a rule, so when the orders stopped they did not know what to do. Numbers and shading felt like new rules. Nobody knew what the Shop was, or Roll.

## What was wrong

1. The demo's checklist was a list of orders (3 orange, 3 blue, 3 purple). It never named the rule and never showed three cards that are **not** a Set.
2. Count and shading were never taught. They began to matter on floors 2 and 5.
3. A wrong pick in a real fight took a heart and never said why.
4. The Shop explained itself in two paragraphs, on a screen with eight other things on it.
5. A friend who came in by a party link was taught nothing.

## One picture for one rule

**The Set check** (`setCheck.ts`, `LabSetCheck.tsx`): one line for each trait that counts. Three small marks (three colors, three shapes, three numbers, three shadings), then the answer: ✓ all the same, ✓ all different, ✗ 2 and 1. The line looks the same whatever the trait is. That is the lesson: it is one rule, not four.

The same picture is used everywhere a Set is talked about, alone and in a party:

| Where | What it does |
|---|---|
| Demo | Fills in as you pick cards, and shows what the third card needs |
| Quiz | Isolates the trait in question, then stamps the answer |
| A real fight, while you are learning | The same, on the line under the gear |
| A wrong pick, for everyone | Says which trait broke it, in your own cards: "2 orange and 1 blue" |
| Tap the trait names over the board | The rule, with an example of each, any time |

## The demo

Color, shape, both, **quiz**, bomb, your turn.

* The goals of the first two lessons are the rule itself: **Same**, **Different**, **You choose**. The third has no order to follow, so the player has to use the rule before the help stops.
* A miss costs nothing: the cards stay in sight while the hero says why ("Not a Set. 2 orange and 1 blue."). After a second miss in a row three cards that work light up.
* **The quiz** ("Is this a Set?"): nine questions. It starts with the two traits they know. A new trait comes in alone and all different, so its three looks are seen and nothing else changes. Then one trait more is asked about at a time, some the same and some different: color the same with everything else different, and last of all everything different. Never more than one trait is added in a step (a test holds this). Nothing goes on by itself: the player looks as long as they like, before an answer and after it. The cards keep their place while lines are added under them, and the traits over the board are the ones in the question. A wrong answer costs nothing, is explained, and its kind comes back once, before the last question.
* The bomb is won, not given. Then: "Now you choose. Any Set hurts the foe!"

## The first climb

* The clock of the first floor waits for the first Set (alone only: a party's clock belongs to everybody).
* The line under the gear says what to do, and the Set check helps, until a player has made 8 Sets with a trait. Then it goes away. Two misses in one fight bring it back for that fight.
* Somebody who finds nothing on floor 1 is shown one card, then two, then three, for free.

## A new trait

Before the first floor where a trait counts that the player has not met: "New trait: Count! Same rule.", an example of each, then questions that build up like the quiz: the new trait alone, then one trait more each time, up to all of the floor's. It stands between the Shop's button and the fight, so no clock is running. In a party it stands before **Ready**, and a new friend gets the colors and shapes there too. It never changes what the server is sent.

## The Shop, by doing

First Shop: only what it needs (four cards, Roll, Fight). Five short steps: this is the Shop and these are your coins; buy a card (left out when no card can be paid for); it is yours and works by itself; Roll once for free; buy more or fight. Then you are on your own. Lock is shown in the first later Shop that has a card you cannot pay for. One new thing for each Shop.

## Seeing it again

The guide of the first Shop is shown once per device. Playing the demo to its end brings it back, with the lessons and the tips, so "Play the Demo" is the whole beginning again (tips that were turned off stay off). v0.1.478 missed this: whoever had seen the old Shop guide never saw the new one.

## Rules kept

"Turn off tips" turns all of it off, except the reason for a wrong pick. No new analytics events. No engine rule changes, so no balance era.

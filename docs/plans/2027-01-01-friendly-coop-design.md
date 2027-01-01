# Playing with friends, made simple

**Why.** In a co-op fight the top of the screen was a dark bar with a room code, a pill for each friend, hearts, ONLINE, a
red ✕ and Leave, and up to five more bars under it. Each friend was drawn a second time beside the hero. On a 320 px phone
with three friends the foe's name and health bar were cut off and the cards shrank to a third. People who do not play
games did not see that they were fighting together, and "Ready Up" beside "Start" left the host wondering which one to tap.

**The idea.** A climb with friends is the same game as a climb alone, with your friends standing next to you. Whatever does
not say that goes away, or goes behind a tap.

## What a player sees

| Moment | One thing to look at | One thing to do |
| --- | --- | --- |
| Play together | your hero, and two shadows waiting beside them | **Invite friends** (or type a friend's code: the fourth letter joins) |
| Team, alone | your hero, empty places, the code | **Send the invite** (the phone's own share sheet) |
| Team, with friends (who started it) | everybody, standing together | **Start!** |
| Team, with friends (who was invited) | everybody, and "You all fight the same foe, at the same time." | nothing |
| Fight | your whole team on the left, one foe on the right, one health bar over both | find a Set |
| Shop | the stall; the faces of your friends over the button, a ✓ on who is done | **Fight!**, then "Waiting for Ana" |
| Out of hearts | your friends, still fighting | **Cheer!** |

* **Nobody presses Ready.** Whoever joins is ready by being there. Somebody who has never played learns the rule first
  (one gold button); picking a hero or learning shows over their head, and Start waits for them by name. The server still has its ready flag: the app
  sends it, so older apps in the same room see what they always saw.
* **One place for each thing.** Friends are in the fight's stage and nowhere else. The code, Remove and who is who are on
  the team page, one tap on a friend away. The way out is the arrow at the top left, as everywhere, and it asks first.
* **News is one line, for a moment** ("Ana is back!"). A friend's hiccup of a few seconds is not news.
* **Your own connection** is one calm line, only while it is broken: "Reconnecting... your Sets still count." They do: see below.
* **Words.** friend, team, code, invite. Never: ally, party, room, host, guest, 2P, KO, caged, foe HP, server, session.

## The connection

What a phone really does: it changes from Wi-Fi to mobile data, sleeps, goes through a tunnel. None of that may cost a Set.

* **A hit is kept until the server has counted it** (`hitLedger.ts`). After a reconnect the server's own total says which
  ones arrived; the rest are sent again, once. The same goes for the last wish of each kind: hero, name, ready, hearts,
  build, seconds won.
* **A dead line is noticed in seconds**: a ping every 10 s with 4 s to answer, and at once when the app comes back, when the
  phone says it is online again, and when you act after a silence. (Pings are answered at the edge and never wake the room.)
* **It never gives up** while the app is open: 0.4 s, then longer, at most every 5 s, with some chance in it so that eight
  phones do not knock at the same moment. A line that hangs while connecting is dropped after 8 s. Only a room you never
  got into gives up, and says so.
* **Making a team** is tried three times before it says that it did not work.
* **A floor nobody started** (the one who starts it lost the line at that moment) is started by whoever leads now.
* **Back to your friends**: closed the app in the middle of a climb? The menu offers the way back first (`seats.ts`).
* **What went wrong is said in plain words** (`sayError.ts`): the server's sentences speak of rooms, hosts and sessions, and
  it is not ours to change for the older apps, so each one is said again here.
* **A hero's picture that is still on its way** is a shadow with a name, never half a friend (`useHeroPictures.ts`).

The room server is shared by every version of the app and is not changed.

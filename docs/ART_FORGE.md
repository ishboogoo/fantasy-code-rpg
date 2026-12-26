# How the Art Forge works

The rule behind everything here: **a recipe before a picture**. A hero or monster is first described as a short list of the game's own parts, and the game draws it. Image AIs change every few months and draw in their own styles; the parts don't.

## Four ways to make something

| In the game | What happens | Cost |
| --- | --- | --- |
| **A hero picks** (`--mode guided`) | One of your own wired heroes reads the description and answers with parts. The hero works read-only, in an empty folder. | A little of that hero's plan or gold |
| **My own words** (`--mode remix`) | Words in the description pick the parts, in English or Japanese. Works offline. | Free |
| **Free online** (browser game only) | A free service paints a face or a monster. See below. | Free, but slow or busy at times |
| **Painted by AI** (`--mode ai`) | Your own image key paints a face or a monster. Battle bodies stay the game's own, because converted bodies have failed every time (see [character-art-journey.md](character-art-journey.md)). | One picture per press, billed to your key |

The first two give three versions to choose from. What you asked for is the same in all three; what you left open changes. **Save** keeps the version on screen, exactly.

If a way fails, the game says why and uses the next free one. It never moves to something that costs money by itself.

**Ready-made** is a shelf of 24 heroes and 24 monsters that ship with the game (`src/forge/shelf.ts`). They are recipes, not pictures, so they cost a few kilobytes and always match the current art.

## The look, in pictures

Alex picked eight pieces that define the look on 27 December 2026: the silver-haired elf mage, the red-haired bard, the dwarf in a helmet, the automaton with a lute, the nine-tailed fox, the purple dragon, the umbrella monster, and the town map.

The first seven are on two small sheets, `assets/look/heroes.png` and `assets/look/monsters.png`. The matching sheet goes with the description to every image AI that takes examples, with the instruction to match the style and never copy a character. The town (`assets/scenes/town-map.png`) is the example for places, which the Art Forge doesn't make yet.

A new pick replaces a sheet: keep it under 512 by 512 pixels, on plain magenta, with whole-number scaling.

## The parts

- **Heroes:** 8 races, 5 jobs, 2 builds, 11 colours each for outfit and cape, and 8 companions. The face is the closest finished portrait, and the body follows its hair and skin. Hair on a portrait is only recoloured when someone chose a colour *and* that portrait's hair shares no shade with its skin or clothes.
- **Monsters:** all 17 kinds the game draws, in 11 colours, with their own glow for the second and last stage.

Adding a part: add it to the list in `src/forge/remix.ts` or `src/forge/parts.ts`, give it words in both languages, and put it in the prompt in `src/forge/recipe.ts`. The tests in `test/forge-art.test.ts` check every combination against the palette and the style check.

## Pictures from an image AI

1. The background is removed.
2. Each new pixel is the **average** of everything under it. Picking single pixels kept the picture's noise.
3. A dark picture is brightened until it reads on the battle screen.
4. Colours snap to the palette, loose crumbs go, and the outline is drawn.
5. The **style check** (`src/forge/style.ts`) looks for one clear figure, enough light, enough contrast and few stray pixels. Its limits are set so that all of the game's own art passes.

A picture that fails is explained in plain words. It is not redone automatically, because each try costs the player money.

## Free online services

Only the player's description is sent, only when they press the button, and only to the service named on screen. The game's own server on the player's computer makes the request; the page still talks to nobody else.

| Order | Service | Needs | Good to know (checked 27 December 2026) |
| --- | --- | --- | --- |
| 1 | Cloudflare Workers AI | The player's own free account | 10,000 "neurons" free a day. `flux-2-klein-4b` uses about 107 for a picture with our example sheet, so about 90 a day. It is the only free one here that takes examples. `flux-1-schnell` is cheaper, about 170 a day, but takes none. On a paid Workers plan, use above the free amount is billed. |
| 2 | Pollinations | Nothing | The older address still answered without a key when last checked; the newer one doesn't. It may stop at any time. Sent with `private` and `safe` on. Its [terms](https://pollinations.ai/terms) of 25 December 2026 allow other apps to use it. They don't mention use without a key either way. |
| 3 | AI Horde | A tick from the player | Run by volunteers. Minutes of waiting are normal, and a request is dropped after ten. Its [terms](https://aihorde.net/terms) say that keyless requests, words and picture, are always given to a public research dataset (LAION), so the game asks it only when the player ticks the box. For ages 13 and up. |

The Cloudflare account is saved as `CLOUDFLARE_ART_KEY`, a name of its own, so a Cloudflare key you already use for other work is never picked up by accident.

If one fails, the game says why and asks the next. If all fail, the versions come from the game's own parts. It never moves on to a paid service, and no shared key ships with the game.

**Updating without a release:** `assets/forge/free-services.json` on `main` can change the order, switch a service off or name a newer model. The game reads it when a player asks for a free picture, at most every six hours, and works without it. It can't add a service or an address: those live in `src/forge/free.ts`, so a new service needs a reviewed change and a release.

Services send JPEG or WebP. The browser turns the picture into a PNG and hands it to the converter, which is why this way isn't in the command line yet.

## What an AI's answer can and can't do

The answer is treated as data from outside. Only names of known parts are read; everything else in it is ignored, including names, text and file paths. The worst a bad answer can do is pick an odd colour.

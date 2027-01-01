# How the Art Forge works

English | [日本語](ART_FORGE.ja.md)

The rule behind everything here: **a recipe before a picture**. A hero or monster is first described as a short list of the game's own parts, and the game draws it. Image AIs change every few months and draw in their own styles; the parts don't.

## Four ways to make something

| In the game | What happens | Cost |
| --- | --- | --- |
| **A hero picks** (`--mode guided`) | One of your own wired heroes reads the description and answers with parts. The hero works read-only, in an empty folder. | A little of that hero's plan or gold |
| **My own words** (`--mode remix`) | Words in the description pick the parts, in English or Japanese. Works offline. | Free |
| **Online (your key)** (browser game only, opt-in) | After you turn it on in Settings, Cloudflare paints with your own key. AI Horde is free, and stays behind its warning. See below. | Cloudflare bills your own account, under a daily cap. AI Horde is free. |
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

## Online painters

**Offline is the default.** The Art Forge draws from the game's own parts unless the player turns free online painters on in Settings.

When online is opted in, **a key is needed**. Cloudflare is bring-your-own-account only, with a daily cap. AI Horde stays off until the player turns it on after a warning. There is no keyless painter that runs just because online is on.

The first time a service is used, the game shows the exact prompt text and the destination URL. The player chooses **once**, **always for this service**, or **cancel**. The switches and "always" are kept in the player's own config folder, per project and per service. Cancel sends nothing.

The game's own server on the player's computer makes the request; the page still talks to nobody else. The same request is cached locally, so a repeat does not hit the service again.

| Service | When it runs | What is sent | Where |
| --- | --- | --- | --- |
| Cloudflare Workers AI | Online opted in, Cloudflare turned on, and the player's own `CLOUDFLARE_ART_KEY` saved | The prompt, and the look sheet for FLUX.2 models | `https://api.cloudflare.com/client/v4/accounts/<account>/ai/run/<model>` |
| AI Horde | Online opted in and AI Horde turned on after the warning | The prompt. Keyless requests go to a public research dataset. | `https://aihorde.net/api/v2/generate/async` |

Cloudflare's free tier is about 90 pictures a day. The game enforces a daily cap of 60 by default. The count covers all of the player's projects on this computer together, and each project checks it against its own cap. If the count can't be saved, nothing is sent to Cloudflare. The player can lower the cap. The cap cannot be raised past 89, so this game's use stays inside the free tier.

The Cloudflare account is saved as `CLOUDFLARE_ART_KEY`, a name of its own, so a Cloudflare key you already use for other work is never picked up by accident. Settings can replace that account or remove it. The saved token is never shown again.

If a service fails, the game says why and may ask the next opted-in one, with its own consent if needed. If all fail, the versions come from the game's own parts. It never moves on to a paid service, and no shared key ships with the game.

**The service list** ships in the npm package as `assets/forge/free-services.json` and is read from the installed files. The game does not fetch that list from GitHub at runtime. The list can switch a service off or name a newer model. It can't add a service or an address: those live in `src/forge/free.ts`.

Services send JPEG or WebP. The browser turns the picture into a PNG and hands it to the converter, which is why this way isn't in the command line yet.

Japanese: [ART_FORGE.ja.md](ART_FORGE.ja.md).

## What an AI's answer can and can't do

The answer is treated as data from outside. Only names of known parts are read; everything else in it is ignored, including names, text and file paths. The worst a bad answer can do is pick an odd colour.

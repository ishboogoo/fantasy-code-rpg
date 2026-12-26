# Character art journey — fantasy-code-rpg

Goal (Alex, 2026-12-21 16:02 JST): characters that feel inspired by early 2000s RPG video game characters. Original designs only; do not copy specific copyrighted characters.
Alex, 16:15 JST: implement any methods that seem likely to work; experiment, implement, verify, retry; document the journey so the same failures are not repeated, and note methods that worked.

Judging rule: compare at the size the player actually sees (battle, quest board, party list), against BOTH main (0.2.9) and the first #44 rebuild. A sprite sheet at large size is not the verdict. Look at the images; do not trust a generator's own score.

Constraints: do not merge. Do not bump the version past 0.2.9 (a bump publishes to npm).

## Attempts so far

### 1. PR #43, first brush-up
- Method: small edits to the existing code-drawn sprites (clearer faces, job gear, a few monsters).
- Result: failed. Changes were too small to fix art that was ugly at baseline.
- Lesson: incremental tweaks to the baseline drawings do not change the look.

### 2. PR #43, stronger pass
- Method: same code-drawn approach, pushed harder.
- Result: failed. Still too small a change.

### 3. PR #44, first full rebuild (commit fe254b8)
- Method: redraw heroes, portraits, and monsters from scratch in the code generators.
- Result: mixed. Battle heroes became a real improvement over main (readable faces, armor or hood, a silhouette instead of stick figures). Portraits were flatter than main. The lich was weaker than main.
- Lesson: a from-scratch code redraw can beat main on battle heroes. It did not beat main on portraits or every foe.

### 4. PR #44, early-2000s redraw (commit 2c7ca16)
- Method: redraw the same code-generated sprites "toward early-2000s RPG characters".
- Result: failed the direction. It does not feel like early-2000s RPG character art, and it does not beat both baselines.
  - Battle heroes: clearer than main, but close to the first rebuild at player size. Aria's face is weaker.
  - Sprite sheet: a bit more costume detail (headbands, gold trim), which does not read as the era.
  - Portraits: flatter than main. Hair reads as a helmet. Faces are simpler and more alike than main's.
  - Foes: goblin, lich, and mimic are recognizable. The mimic is better than the first rebuild's box. None clearly beats main. Main's foes have more distinct shapes and detail.
- Lesson: another pass that draws pixels procedurally in code has stayed in the same crude range across three rebuild-level attempts. Do not repeat that method unchanged.

## Pattern
Every attempt so far generated the art pixel by pixel in code. Heroes in battle improved once. Portraits and foes have not beaten main. The era direction (early 2000s RPG) has not been reached.

## Next
Try methods that are actually different from procedural pixel drawing, and record each one below with the comparison images and a plain verdict.

## Log of new attempts

Image generation was available. The built-in image tool drew original pictures. No paid image API was called, and no purchased credit was spent.

Sizes stayed the same: battle heroes 42×54, portraits 66×66 including the outline, most foes 74×74, dragon 114×98. The game still draws heroes at 3×, portraits at 1×, foes at 3× in battle and 2× on the quest board.

### 5. Image-model illustration, then downscale
- Method: generate an original illustration on a flat cyan background, key out the cyan, crop, BOX-resize to the game size, snap each pixel to the game palette, add a 1px ink outline.
- Result at player size: the first portraits that moved toward the era. At 66px a face, hair, and costume still read. Battle Aria at 42×54 lost the face. Goblin and lich downscales were muddy. The mimic was the strongest early foe.
- Verdict: keep the method for portraits as a lead. Do not ship the first muddy foes or the battle hero.
- Lesson: a detailed illustration can survive a downscale to portrait size. The same source does not survive 42×54 battle size. Cyan keying has to be loose enough to catch a slightly off cyan, or a background fringe stays.

### 6. Ask the image model for crisp pixel art
- Method: prompt for hard-edged pixel art, then run the same downscale.
- Result: the model still drew illustrations. The downscales stayed muddy.
- Verdict: failed.
- Lesson: asking for pixel art does not make this image model draw pixel art. The conversion has to do that work, or a later prompt has to be checked by looking at the source image.

### 7. Posterize, then nearest-neighbor
- Method: reduce colors first, then nearest-neighbor resize.
- Result: speckled. Worse than the BOX resize.
- Verdict: failed.
- Lesson: nearest-neighbor keeps the noise. BOX averaging before the palette snap is the cleaner downscale.

### 8. Larger battle sprite
- Method: convert a battle drawing to 64×82 and draw it at 2×, so the on-screen size stays close to 42×54 at 3×. Layout was not changed.
- Result: a chibi source kept a face and a cape, but the body was muddy and the sword disappeared. A detailed source was noisy. Neither clearly beat the first rebuild.
- Verdict: failed. Size was left alone.
- Lesson: a modest size bump does not rescue a muddy conversion. The first rebuild still reads better at battle size.

### 9. Hand-authored 42×54 maps
- Method: write the battle pixels by hand, six passes, still original designs.
- Result: pass 6 was the best of the six and still lost to the first rebuild. The sprite was smaller and stiffer, the sword detached, and the hair read as a helmet. Several passes also came out 55 or 56 rows instead of 54.
- Verdict: failed.
- Lesson: hand maps at this size can match the old crude range. They did not beat the first rebuild, and they are slow to retry.

### 10. Simpler illustration sources
- Method: regenerate Rook's portrait, the goblin, the lich, and the mimic with simpler shapes and fewer small details, then downscale again.
- Result: those four improved over the muddy first downscales. Goblin, lich, and mimic were more characterful, but still noisier than the later pixel-source versions. Rook at 1× was softer than main.
- Verdict: useful, not enough to ship.
- Lesson: a simpler source survives the downscale better than a busy illustration. Softness at party size is still a problem.

### 11. Simpler party portraits, and a battle prompt that produced real pixel art
- Method: simpler portrait sources for the four demo heroes. A battle prompt that, this time, came back as actual pixel art rather than an illustration.
- Result: portraits at 3× looked era-like. At true 1× party size they were softer than main. Battle Aria at 42×54 was still noisier than the first rebuild. A 64×82 Aria at 2× kept more costume and still did not clearly beat the first rebuild.
- Verdict: portraits not shipped from this pass. Battle heroes not shipped.
- Lesson: a large preview lies. Judge portraits at 1×, the size the party list uses. A pixel-art source helps, and it still has to beat the first rebuild at battle size.

### 12. Pixel-art source, mode downscale
- Method: use sources that are already pixel art. For each output pixel, take the most common palette color in that source block, then outline.
- Result: portraits and several foes looked better on isolated sheets, but the conversion darkened them. At 1× party size the four demo portraits read as distinct characters and beat main, the first rebuild, and the early-2000s pass, though they were darker and softer than main. Goblin, lich, and mimic read on the quest board. The battle lich failed: the skull barely read, and the robe dissolved into the dark battle background under the matrix rain. Wyvern, dragon, hydra, kasa, ouroboros, wisp, and phoenix were left off because the dark sprites were not clearly better. The nurikabe became a stone figure and lost the wall. Battle heroes from the same method did not clearly beat the first rebuild.
- Verdict: the portrait and foe direction worked. The dark conversion did not. Battle heroes stayed on the first rebuild.
- Lesson: judge foes on the battle screen, with the rain, not only on a lit sheet. A dark sprite that reads on parchment can fail in battle. Keep the nurikabe as a wall. Do not replace battle heroes unless the new sprite clearly beats the first rebuild.

### 13. Brighten the pixel-art source before the palette snap
- Method: same pixel-art sources. Lift brightness before the BOX resize and the game-palette snap. Portraits: brightness 1.25, contrast 1.08. Most foes: brightness 1.45, contrast 1.15. The lich needed a stronger lift, brightness 2.2 and contrast 1.2, because the battle rain hid the skull at 1.45. A free 20-color palette was also tried.
- Result at player size:
  - Portraits at 1× and 3× were clearer than the darker portraits and still beat main, the first rebuild, and the early-2000s pass. On the party list, Aria, Rook, Mira, and Cass read as different people, with hair, faces, and costume.
  - Goblin, mimic, slime, orc, golem, and the other kept foes read on the quest-board parchment and on the battle background. They are more creature-like than main's simpler shapes.
  - The lich at 1.45 failed the battle screen. At 2.2 the skull, hood, robe, staff, and green orb read through the rain. The board lich reads on the parchment. Main's battle lich is still a bit brighter and simpler; the 2.2 lich is the one that both reads and looks like a character.
  - After merging main's new battle background (stone floor and ridge), the 2.2 lich was captured again. The skull, hood, staff, and orb still read. Main's lich on that same background is brighter and simpler.
  - The free palette looked similar to the game-palette version. The art guide asks for the game palette, so the free palette was not shipped.
  - Bright battle Aria at 42×54 was still noisier than the first rebuild.
  - The nurikabe still became a stone figure.
- Verdict: this is the method on the branch for the four demo portraits and for every foe except the nurikabe. Battle heroes stay the first rebuild. The nurikabe stays on the earlier drawer.
- Lesson: brightness has to be set for the darkest screen the sprite appears on. The lich needed more lift than the other foes. Stay on the game palette. A brighter conversion still does not make a 42×54 battle hero beat the first rebuild.

### 14. Same bright conversion on battle heroes
- Method: convert the pixel-art battle drawings to 42×54 with the bright pipeline from attempt 13.
- Result: still noisier than the first rebuild at battle size. Faces and swords lost the clean read of the first rebuild.
- Verdict: not shipped.
- Lesson: do not replace the first-rebuild battle heroes with a downscaled drawing until a player-size comparison clearly wins.

## What was on main before this pass
- Battle heroes: the first rebuild (`fe254b8`). They beat main. They are not a new early-2000s redraw.
- Portraits: converted pixel art for the demo seeds `aria`, `rook`, `mira`, and `cass`. Any other look still uses the earlier portrait drawer, so a mixed party can mix styles.
- Foes: converted pixel art at stage 0 for slime, goblin, orc, golem, wyvern, lich, mimic, hydra, dragon, kasa, ouroboros, wisp, kitsune, chimera, phoenix, and sphinx. The nurikabe stays the wall. The play screen asks for stage 0. A later evolved stage falls back to the earlier drawer, so that foe would change style.
- The converted sprites are softer than main's clean shapes. They read at player size, and they are closer to early-2000s RPG character art than main, the first rebuild, or the early-2000s pass.

## What worked
- Draw the character as a picture first, then convert it down. Procedural pixel drawing did not get there.
- Use a source that is already pixel art, BOX-resize, snap to the game palette, and brighten before the snap.
- Judge at the size the player sees, including the battle rain.
- Keep a piece only when it clearly beats both baselines. Restore the earlier drawing when it does not.

## What failed
- Another procedural redraw.
- Asking the image model for pixel art and trusting the prompt.
- Nearest-neighbor after posterize.
- A larger battle canvas.
- Hand maps at 42×54.
- Shipping a dark conversion that only looked good on an isolated sheet.
- Replacing battle heroes with the downscaled drawings.
- Turning the nurikabe into a figure.

### 15. Chunky or painterly battle drawings, bright BOX conversion
- Method: new battle sources for Aria and Rook, including an attack pose, converted to 42×54 with the bright pipeline from attempt 13. This is another downscale of a battle drawing, tried because the sources were chunkier than the earlier ones.
- Result: at battle size both sprites were smaller and muddier than the first rebuild. The sword and the face collapsed.
- Verdict: failed. Battle heroes stay the first rebuild.
- Lesson: a chunkier source still does not beat the first rebuild after a downscale to 42×54.

### 16. Painted dwarf portrait, and a wide nurikabe wall
- Method: a painted dwarf portrait and a wide mossy wall, same bright conversion.
- Result: the painted dwarf at 1× was darker and less clear than the earlier drawer. The wide wall stayed a wall, but at board and battle size it was darker and busier than main's simpler wall.
- Verdict: not kept.
- Lesson: a painted portrait source can lose at party size. A wall source is the right subject for the nurikabe, and it still has to beat the wall already on main.

### 17. Pixel-art dwarf portrait
- Method: a pixel-art dwarf source in the same family as the shipped demo portraits, then the bright conversion.
- Result: at 1× the helmet, eyes, and beard read, and the portrait matches the demo portrait style better than the drawer.
- Verdict: kept, and later replaced by a clearer dwarf fighter from the sheet pass.
- Lesson: portrait sources that are already pixel art keep converting more cleanly than painted sources.

### 18. Small battle sprite on a large canvas, and a block battle sprite
- Method: ask for a small battle figure, then convert it. Later, ask for a sprite built from large square pixels and convert that too.
- Result: both sources were still detailed drawings. At 42×54 the figure shrank and the sword became a thin line. Neither beat the first rebuild.
- Verdict: failed.
- Lesson: asking for a small sprite does not produce a native 42×54 drawing. Do not replace the first-rebuild battle heroes with these conversions.

### 19. Tall nurikabe wall
- Method: a tall brick wall with moss, a face, and a crack. No arms and no body. Bright conversion to 74×74.
- Result: it stays a wall. Bricks, moss, face, and crack read on the quest-board parchment and on the battle background. Main's wall is flatter and simpler. The new wall is the clearer character and still reads as a wall.
- Verdict: kept for every stage.
- Lesson: keep the nurikabe a wall. A tall brick source can beat the earlier wall without becoming a figure.

### 20. Evolved foes from the stage 0 art
- Method: keep the converted stage 0 sprite for later stages, and mark stage 1 with a scar and stage 2 with a gold crown, instead of falling back to the earlier drawer.
- Result: the converted creature clearly beats the fallback drawer at battle size and board size. The crown reads. The first scar placement used the top of the bounding box, so wings and tails left the scar on empty pixels for the dragon, kitsune, and phoenix. A later search that paints the scar on the first solid patch under the top puts a mark on every foe. The scar is still faint at player size. The play screen still asks for stage 0.
- Verdict: kept.
- Lesson: evolution should stay on the converted sprite. Falling back to the earlier drawer changes the art style. A mark has to land on the body, not on the empty edge of the box.

### 21. Hair and skin recolor
- Method: remap palette ramps on a finished portrait, then a tighter mask that tried to recolor only the hair.
- Result: gold-ramp recolor also painted the face. The tighter mask still left a blue band across the forehead.
- Verdict: failed. Not shipped.
- Lesson: hair and skin colors overlap the face after the palette snap. Do not recolor a finished portrait to fake another look.

### 22. Portrait sheets, then the bright conversion
- Method: generate four original busts on one sheet, using a shipped portrait as a style reference, slice the cells, and convert each to 66×66. Judge every cell at 1× against the earlier drawer. Reject a cell when the drawing does not match the race, build, or job.
- Result: the checked portraits read at party size and beat the drawer. A painted beastkin source failed and was replaced. One dwarf sheet drew men when women were requested, and those cells were not used. Looks without an exact portrait still use the earlier drawer, including dwarf women clerics and bards, and hair or skin combinations that were not drawn.
- Verdict: kept for the exact looks that beat the drawer. Demo seeds `aria`, `rook`, `mira`, and `cass` stay the shipped portraits.
- Lesson: slice a sheet only after looking at each cell. Key a portrait by the look that was actually drawn. An unmatched look should keep the earlier drawer.

### 23. Illustration portraits for the last automaton and fae looks
- Method: one sheet came back as illustrations rather than chunky pixel art. Convert those cells with the same bright pipeline and judge at 1×.
- Result: at party size the faces, steel features, scarf, hood, and wings still read, and they beat the drawer.
- Verdict: kept for those looks.
- Lesson: an illustration can still survive the portrait downscale. It has to be checked at 1×, the same as a pixel source.

### 24. Portrait head pasted onto the first-rebuild battle sprite
- Method: scale the converted Aria portrait head and paste it onto the first-rebuild battle sprite.
- Result: at battle size the paste did not make a clearer fighter than the first rebuild.
- Verdict: failed. Battle heroes stay the first rebuild.
- Lesson: a pasted portrait head does not beat the first rebuild at 42×54.

## What is on the branch
- Battle heroes: the first rebuild. They still read better at battle size than the new conversions.
- Portraits: the four demo seeds stay the shipped portraits. 84 other exact looks use converted pixel art. Hair and skin are hashed from the hero id, and about one in five hashed looks hits one of those portraits. A look with no exact portrait still uses the earlier drawer, including dwarf women clerics and bards, so a mixed party can still mix styles.
- Foes: converted pixel art for every kind, including the nurikabe wall. Evolved stages keep that art and add a scar or a crown.
- The converted sprites are softer than main's clean shapes. They read at player size, and they are closer to early-2000s RPG character art than the earlier drawer.

## Style survey after the converted art shipped
Alex asked for stages 0, 1, and 2 that are easy to tell apart from a distance, and for the rest of the artwork to match the converted pixel art. Judged at player size: portraits at 1×, battle heroes at 3×, foes at 2× on the quest-board parchment and 3× on the battle background, plus a half-size far view, and the title cover at 1152×648.

Already the new style:
- Stage 0 foes, including the nurikabe wall.
- Demo portraits and the 84 exact converted portrait looks.
- Guild Town and the battle background. Both are the current pixel scenes. The rain overlay is the same green code rain.

Still the older style, or out of date:
- Battle heroes and hero cards. Cards draw the first-rebuild battle sprite. Those sprites are readable, and they are flatter and simpler than the converted portraits and foes.
- The shipped title cover still showed the heroes from before the first rebuild. A fresh render of the cover generator showed the first-rebuild heroes. The cover dragon is a poster silhouette, not the converted battle dragon.
- Portraits with no exact converted look used the earlier drawer. That included dwarf women clerics and bards, the guild clerk, and most hashed hair and skin combinations. About one hashed look in five hit an exact portrait.
- Evolved foes kept the converted art, but stage 1 was a faint scar and stage 2 was a small crown. From a distance the three stages looked the same.
- The play screen still asks for stage 0. Quests do not store an evolution stage, and this pass does not change the enemy state machine.

### 25. Lighten the body for later foe stages
- Method: keep the converted sprite, lighten the body one palette step at stage 1 and two steps at stage 2, add an ember outline and then a gold outline, and put moss and holes on the nurikabe.
- Result: the far view told the stages apart, but stage 2 washed the creatures pale and lost their colors.
- Verdict: failed. Not shipped.
- Lesson: a stage mark has to change the silhouette or the outline. Lightening the body destroys the creature.

### 26. Sash, aura, and crown
- Method: keep body colors. Stage 1 adds a gold sash and a 2px ember aura. Stage 2 adds a purple sash, a gold aura, and a large crown. The nurikabe gets a wider crack and moss.
- Result: stages read from a distance, and the creatures stay recognizable. The sash crosses faces on the slime, goblin, lich, dragon, and phoenix.
- Verdict: failed. Not shipped.
- Lesson: a band across the body can mark a stage and still ruin the face. Keep the mark off the eyes.

### 27. Aura, crown, and wall damage
- Method: stage 1 is a 2px ember aura. Stage 2 is a 2px gold aura and a large gold crown. The nurikabe stays a wall: stage 1 adds a moss cap, a wider crack, and a chipped edge; stage 2 adds a heavier moss cap, a broken corner, holes, and darker lower stones.
- Result: on parchment, on the battle background, and in the far view, stages 0, 1, and 2 are easy to tell apart. Faces stay clear. The nurikabe still reads as a wall with a face.
- Verdict: kept.
- Lesson: an outline color and a crown can mark a stage without covering the creature. A wall stage should change moss, cracks, and the outline of the wall.

### 28. Dwarf woman cleric and bard portraits
- Method: draw two adult dwarf women with no beards, brighten, and convert to 66×66. Key them as `dwarf|feminine|cleric|ember|skin` and `dwarf|feminine|bard|gold|umber`.
- Result: at 1× both beat the earlier drawer, which still drew those looks as bearded figures, and they match the converted portraits.
- Verdict: kept.
- Lesson: a missing look needs its own drawing. The drawer is not a stand-in once the converted portraits are the style.

### 29. Converted portrait when the exact hair and skin were not drawn
- Method: after an exact look misses, use a converted portrait of the same race, build, and job. Prefer the same hair when that portrait exists. Do not recolor a finished portrait.
- Result: at 1× the clerk, a hashed fighter, and the other unmatched looks show converted portraits instead of the drawer. A sample of 1500 hashed looks no longer falls through to the drawer. Hair on the portrait can differ from the battle sprite, because the sprite still uses the hashed colors.
- Verdict: kept.
- Lesson: an unmatched look should stay in the converted style. Recoloring a finished portrait already failed, so the fallback uses a portrait that was actually drawn.

### 30. Battle hero redraw in the converted style
- Method: draw the five jobs as chunky battle figures in the portrait style, then convert each to 42×54. A second pass brightened the source first.
- Result: at battle size the figures are closer to the portraits, but faces are smaller, weapons are thinner, and the thief is darker than the first rebuild. Brightening did not fix that.
- Verdict: failed. Battle heroes stay the first rebuild.
- Lesson: a converted battle sprite can look right on a large sheet and still lose at 42×54. Do not ship it unless it beats the first rebuild at battle size.

### 31. Rim light on the first-rebuild heroes
- Method: lighten the upper-left edge of each color region on the first-rebuild sprites, without changing the silhouette.
- Result: at battle size the change is barely visible. The heroes still look like the first rebuild, not like the converted portraits.
- Verdict: failed. Not shipped.
- Lesson: a small edge light does not move the battle heroes into the converted style.

### 32. Converted dragon on the title cover
- Method: replace the poster silhouette with the converted battle dragon, first at native size and then at 2×, and move the fire breath.
- Result: the native dragon is readable and matches the battle dragon, but the fire no longer leaves its mouth and the poster fight is weaker. The 2× dragon covers the title and the fire misses the mouth.
- Verdict: failed. The silhouette stays.
- Lesson: the title dragon has to keep the fire and the title readable. Matching the battle sprite is not enough if the poster fight gets worse.

### 33. Refresh the title cover party
- Method: render the cover again from the current generator, so the party is the first-rebuild battle heroes.
- Result: at title size the party matches the heroes the player sees in battle. The shipped cover still showed the older hero drawings.
- Verdict: kept.
- Lesson: a stale cover can keep an older style after the battle sprites have already changed.

### 34. Mixed pixel size on the pose sheets
- Method: measure the source pose sheets. Fighter idle runs were about 7–8 pixels across, while fighter attack and victory were about 4. Mage idle was about 8, against 4–5 on attack and victory. Thief poses were closer. The old conversion fitted each pose on its own, so a chunky idle and a finer attack could both land on the 42×54 grid.
- Result: the before sheet shows the idle poses blockier than the poses beside them. Blurring the finer poses would hide the mismatch without putting every pose on one grid.
- Verdict: failed. Not shipped.
- Lesson: matching the output canvas is not the same as matching the pixel size. Convert every pose with one scale and one sampling.

### 35. One pixel grid for every battle pose
- Method: redraw the pose sheets so idle, attack, and victory share one source pixel size, using the fighter sheet as the reference. Cut each figure out as its own shape, so a sword that crosses the gap is not clipped. Convert all fifteen poses with one BOX scale, limited by the tallest figure, bottom-center them on 42×54, snap to the portrait palette, and add the same 1px outline. No blur.
- Result: at battle size, 3×, the pixel blocks are the same square on idle, attack, and victory, and across the five jobs. Faces, weapons, and silhouettes read on the battle screen and on the hero card at 6×. The shared scale makes the figures a little shorter than a per-pose fit, because victory has to fit the same grid. Each job has one baked look, so hashed race, hair, and skin do not change the battle sprite. The demo party still reads: pink-haired fighter, beastkin thief, elf mage, elf cleric.
- Verdict: kept for fighter, mage, cleric, thief, and bard.
- Lesson: one scale and one sampling keep a character from changing pixel density when the pose changes.

### 36. Title cover from the unified heroes
- Method: render the cover again from the unified battle heroes. Keep the poster silhouette dragon, the fire, and the title.
- Result: at title size the party matches the heroes on the battle screen and the card. The dragon, fire, and title stay readable.
- Verdict: kept.
- Lesson: the cover party has to be stamped from the heroes the player actually sees.

### 37. Horns and spikes on evolved foes
- Method: keep the converted stage 0 art. On stage 1, add one ember horn, side spikes, and an ember outline. On stage 2, add two gold horns, longer spikes, and a gold outline. If the sprite already touches the canvas edge, shrink it just enough for the horns and spikes to fit. The nurikabe keeps the wall damage. Faces stay uncovered.
- Result: at board size, stage 2 horns and spikes change the outline, and stage 1 is readable by the single horn and the ember marks. At half-size far view, stage 2 horns still read on the slime, goblin, golem, wyvern, lich, hydra, dragon, kitsune, chimera, and sphinx. Stage 1 is clearer than the old thin aura, but the single horn is still small at half size. The nurikabe stages stay distinct by moss, cracks, and damage. The play screen still asks for stage 0, and quests do not store an evolution stage, so a player never sees stage 1 or stage 2.
- Verdict: kept. Stage 2 now changes the silhouette. Stage 1 is still the weaker far-view mark.
- Lesson: a rim color does not survive shrinking. A horn or a spike does, if it is large enough to change the outline.

### 38. Show evolution stages in live play
- Method: read the stage from the same settled failures as the enemy state machine. No losses is stage 0, one settled loss is stage 1, two settled losses is stage 2. A result still at the Treasure Vault does not advance the stage. The play state sends that stage with each quest, the battle start event carries it, and the quest board and the battle screen draw `foe2` with that stage.
- Result: a fresh quest appears as stage 0. After a settled loss it returns as stage 1, and after a second settled loss as stage 2. The board and the battle screen both show the matching sprite and the stage number.
- Verdict: kept.
- Lesson: the stage has to come from the battle ledger. A hardcoded stage 0 hid every later form, even after the art existed.

### 39. Slime stages that change silhouette, mass, and color
- Method: leave the stage 0 slime as the converted blob. Stage 1 grows three short spikes and side spikes, cuts valleys in the outline, and shifts the body toward olive, with an ember rim. Stage 2 grows a tall gold crown joined to the head, longer spikes, a teal body, and a gold rim. Eyes, mouth, and the dark outline stay. The marks are drawn on the same pixel grid. No blur, and the slime is not shrunk to make room.
- Result: at battle size, board size, and half-size far view, stage 0 is a smooth green blob, stage 1 is a spiked olive slime, and stage 2 is a crowned teal slime. The face stays clear.
- Verdict: kept.
- Lesson: a small horn on a round slime disappears at half size. The stage has to change the outline, the height, and the body color together.

### 40. Goblin, orc, and dragon stages that change silhouette, gear, and color
- Method: leave stage 0 as the converted sprite. Later stages remap the existing highlight, midtone, and shadow ramps so muscle, cloth, and the 1px outline stay intact. Goblin stage 1 becomes a rust-olive raider with a crimson-and-iron tunic, an iron club, and an ember rim. Goblin stage 2 becomes an emerald-teal warlord with a purple-and-gold tunic, a glowing weapon head, a compact gold crown on the head contour, and a gold rim. Orc stage 1 becomes a scorched-bronze berserker with iron pauldrons, an ember axe edge, and an ember rim. Orc stage 2 becomes an obsidian war-chief with gold pauldrons, belt, and axe, a compact horned crest, and a gold rim. Dragon stage 1 becomes an ember elder with a horned crest and jagged wings. Dragon stage 2 becomes a cyan ancient with a gold horn crown, a glowing core, matrix-rune marks, and a gold rim. Faces stay clear. The marks sit on the same pixel grid. No blur, and the sprites are not shrunk to make room.
- Result: at battle size, board size, and half-size far view, the three stages of goblin, orc, and dragon differ by body color, gear, and a compact crown or crest, the same way the slime stages do.
- Verdict: kept.
- Lesson: a flat helm or pauldron pasted over a shaded sprite reads as a sticker. Later stages have to recolor the existing shaded pixels, and any new gear has to follow the contour.

## What is on the branch now
- Battle heroes and cards: converted poses on one 42×54 grid. Idle, attack, and victory use the same scale and the same sampling. One baked look per job.
- Portraits: demo seeds stay. Exact converted looks stay. Dwarf women clerics and bards now have converted portraits. Any other look uses a converted portrait of the same race, build, and job.
- Foes: converted art. Most kinds use horns and spikes on later stages. The slime, goblin, orc, and dragon stages change silhouette, gear, and body color. The nurikabe stages differ by moss, cracks, and damage. The quest board and the battle screen draw the stage from settled failures, so a player can see stage 0, stage 1, and stage 2.
- Cover: the party matches the unified battle heroes. The poster dragon stays the silhouette.
- Town, battle background, rain, and the party portraits already matched the converted style and were left as they were.
- Settings, library, and the treasure vault are text on the rain background. There is no separate ledger scene.

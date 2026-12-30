// Run one real game server per process, sharing just the test's temporary configuration.
import { startPlay } from "../../src/play.ts";
import { Store } from "../../src/store.ts";

const project = process.argv[2]!;
new Store(project).init();
const game = await startPlay(project, 0);
process.once("disconnect", () => game.close());
process.send!(game.url);

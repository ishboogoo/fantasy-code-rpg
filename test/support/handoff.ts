// Run by the shell hero during its turn, so the request has the battle's actual timestamp.
import { join } from "node:path";
import { AskBook } from "../../src/asks.ts";

const book = new AskBook(join(process.cwd(), ".fcrpg", "chronicle"));
const ask = book.create({ hero: "smith", quest: "q1", tool: "Bash", move: "CAST", target: "git push", need: "openPr", reason: "rank" });
book.decide(ask.id, "handoff", "cass");

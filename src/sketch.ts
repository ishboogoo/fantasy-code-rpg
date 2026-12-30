// The renderer accepts only bounded grid data. No markup, URLs, styles,
// actions or executable controls can be supplied by the model.
const shapes = {
  diagram: ["step", "choice", "store"],
  mockup: ["heading", "text", "input", "button", "picture"],
} as const;
export type SketchKind = keyof typeof shapes;
type Shape = typeof shapes[SketchKind][number];
type Item = [Shape, string, number, number, number, number];
export interface Sketch {
  kind: SketchKind;
  title: string;
  items: Item[];
  arrows: [number, number][]; // one-based item numbers
}
const invalid = "Check the sketch. Keep items inside the grid, separate and labeled.";

function label(input: unknown, max: number) {
  if (typeof input !== "string" || !input.trim() || input.length > max || /[\u0000-\u001f\u007f]/.test(input))
    throw new Error(invalid);
  return input.trim();
}

export function sketch(data: unknown): Sketch {
  if (!data || typeof data !== "object" || Object.keys(data).sort().join() !== "arrows,items,kind,title")
    throw new Error(invalid);
  const { kind, title, items, arrows } = data as Sketch;
  if ((kind !== "diagram" && kind !== "mockup") || !Array.isArray(items) || !items.length || items.length > 12 ||
      !Array.isArray(arrows) || arrows.length > 16 || (kind === "mockup" && arrows.length)) throw new Error(invalid);
  const out: Sketch = { kind, title: label(title, 48), items: [], arrows: [] };
  for (const it of items) {
    if (!Array.isArray(it) || it.length !== 6 || !shapes[kind].some(t => t === it[0]) ||
        !it.slice(2).every(Number.isInteger)) throw new Error(invalid);
    const [type, text, x, y, w, h] = it;
    if (x < 0 || y < 0 || w < 3 || h < (kind === "diagram" ? 2 : 1) || x + w > 24 || y + h > 14 ||
        out.items.some(([, , a, b, u, v]) => x < a + u && y < b + v && x + w > a && y + h > b))
      throw new Error(invalid);
    out.items.push([type, label(text, 48), x, y, w, h]);
  }
  for (const arrow of arrows) {
    if (!Array.isArray(arrow) || arrow.length !== 2 ||
        !arrow.every(n => Number.isInteger(n) && n >= 1 && n <= items.length)) throw new Error(invalid);
    const [from, to] = arrow;
    if (from === to || out.arrows.some(([a, b]) => a === from && b === to)) throw new Error(invalid);
    out.arrows.push([from, to]);
  }
  return out;
}

export function sketchPrompt(kind: SketchKind, ja: boolean) {
  const example = kind === "diagram"
    ? { kind, title: "…", items: [["step", "…", 1, 2, 7, 3], ["choice", "…", 13, 2, 8, 3]], arrows: [[1, 2]] }
    : { kind, title: "…", items: [["heading", "…", 2, 1, 20, 2], ["button", "…", 2, 10, 8, 2]], arrows: [] };
  return (ja
    ? "提案する図を JSON だけで返す。題名とラベルは日本語で各48文字以内。要素は種類、ラベル、左、上、幅、高さの順。左上を0,0とする24×14のマス内に、幅3以上、高さ2以上の要素を重ねず1〜8個配置。矢印は1から数えた要素番号の組。画面案では空配列。種類は "
    : "Propose only JSON. English title and labels up to 48 characters. Use 1–8 non-overlapping items [type,label,left,top,width,height] on a 24×14 grid starting at 0,0. Minimum size 3×2. Arrows pair one-based item numbers. Leave arrows empty for a mockup. Types are ") +
    shapes[kind].join(", ") + ".\n" + JSON.stringify(example);
}

// A handoff travels as readable text through the ordinary draft review.
// Coordinates let another specialist reconstruct the selected layout.
export function sketchText(d: Sketch, lang: "en" | "ja") {
  const ja = lang === "ja";
  const names = { step: "手順", choice: "分岐", store: "保存先", heading: "見出し", text: "本文",
    input: "入力欄", button: "ボタン", picture: "画像枠" };
  const title = ja ? d.kind === "diagram" ? "構成図" : "画面案" : d.kind === "diagram" ? "Diagram" : "Mockup";
  const lines = d.items.map(([type, text, x, y, w, h], i) =>
    `${i + 1}. ${ja ? names[type] : type} · ${text} (${x},${y} · ${w}×${h})`);
  if (d.arrows.length) lines.push(d.arrows.map(([a, b]) => a + " → " + b).join("   "));
  return [title + " · " + d.title, ...lines].join("\n");
}

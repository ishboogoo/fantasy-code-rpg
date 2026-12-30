# Fantasy Code RPG

[English](README.md) | 日本語

[![npm](https://img.shields.io/npm/v/fantasy-code-rpg?color=1f8a3c)](https://www.npmjs.com/package/fantasy-code-rpg)
[![CI](https://github.com/ishboogoo/fantasy-code-rpg/actions/workflows/ci.yml/badge.svg)](https://github.com/ishboogoo/fantasy-code-rpg/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1f8a3c)](LICENSE)
[![Good first issues](https://img.shields.io/github/issues/ishboogoo/fantasy-code-rpg/good%20first%20issue?label=good%20first%20issues&color=7dff9a)](https://github.com/ishboogoo/fantasy-code-rpg/contribute)

**Fantasy Code RPG は、本物のAIコーディングエージェントの仕事を、16ビット風のタクティカルRPGに変えます。** Claude Code、Codex、Gemini CLI、各種 API のモデルがパーティを組みます。あなたの仕事はモンスターになり、達成条件がその HP です。見た目も遊び方も1990年代の家庭用RPG風ですが、だれに書かせ、試させ、出荷させてよいかは、その下で動くハーネスが実績で決めます。

![Fantasy Code RPG のタイトル画面。16ビット風の幻想的な風景、立体的なロゴ、日本語のメニュー](docs/screenshots/ja/title-screen.png)

ゲームの名前は *Fantasy Code RPG*、コマンドは `fcrpg` です。ゲーム内の表示は、英語と日本語を切り替えられます。

## ギルドを見てみる

| ギルドの町 | 4対1の戦闘 | 6対5の集団戦 |
|---|---|---|
| ![歩き回れる16ビット風のギルドの町。クリスタルの噴水の前にパーティが立ち、町の人、はじめの一歩の案内、小さな地図が見える](docs/screenshots/ja/guild-town.png) | ![ミミックとの4対1の戦闘。藍色のウィンドウに、HPと残りターンのゲージが並ぶ](docs/screenshots/ja/battle-4v1.png) | ![カメラを引いた6対5の集団戦。右に仲間、左にゴブリンたちとリッチが向かい合う](docs/screenshots/ja/battle-6v5.png) |

町を歩き、パーティを送り出しましょう。敵が群れになると、カメラが引いて全体を映します。画像は 0.5.0 の直前の `main` で撮ったものです。0.4.0 では見た目が違う画面があります。

## いまできること

`main` にある、いま遊べるギルドの内容です。バージョンは **0.4.0** です。「0.5.0から」とあるものは `main` に入っていて、npm には 0.5.0 で届きます。

- **16ビット風のアートとタイトル画面。** オリジナルのドット絵の風景、描き下ろしのロゴ、星のきらめき、不死鳥の火の粉。メニューからギルドに入ります。
- **歩き回れるギルドの町。** 広場を歩き、町の人と話し、名所を訪ね、ワープで移動できます。酒場、アート工房、クエスト掲示板、トロフィーホール、飛空艇は、実際に入れる場所です。
- **5つの知識レベルで語られる戦闘。** ビギナー、アプレンティス、エンジニア（0.4.0 ではアドベンチャー）、ベテラン、ハードコア。同じ戦いを、身近なたとえから専門的な細部まで、違う言葉で伝えます。勝敗を決めるのは、ジョブ、コンボ、状態異常、評議会です。
- **斜めの隊列と自動カメラ。** 仲間は右側、敵の群れは左側に斜めに並び、向かい合います。4対1より大きな戦いになると、全員が画面に入るまでカメラが引きます。
- **戦闘中に変わるボス。** ボスは次の姿になり、回復し、激怒し、増援を呼びます。本物のギルドでは、仕事が大きくなったとき、同じチェックに2回失敗したとき、ターンでエラーが出たときに起こります。練習用ギルドには、それぞれのボタンもあります。
- **アート工房。** 最初の設定はオフラインです。仲間や敵のデザインは、コードで人に渡せます。0.5.0からは、ゲームの部品を組み合わせる「レシピ」が基本になり、できあいの棚も付きます。オンラインで描くサービスも2つ増えます。自分のキーで使う Cloudflare と、注意を読んでから使う AI Horde です。どちらも使うかどうかは自由です。くわしくは [docs/ART_FORGE.ja.md](docs/ART_FORGE.ja.md)。
- **広がり続けるワールドマップ。** 飛空艇に乗り、地図を動かしたり拡大したりして、次のクエストの場所を選びます。ギルドが冒険するほど、地図は広がります。
- **トロフィーホール。** ブロンズから神話級まで、パーティの活躍、知識レベルごとの勝利、作ったアート、難しい戦術をトロフィーに残します。
- **レイド掲示板。** ボスを貼り出し、招待コードを友だちに送り、コードを交換しながら少しずつ倒します。リアルタイムの協力プレイではありません。
- **16ビット風のサウンド。** 効果音と音楽はブラウザの中で作られます。音声ファイルのダウンロードはありません。
- **ギルド準備。** コマンドでもブラウザでも、Claude Code、Codex、Gemini CLI、API キーを探し、最初のパーティを組めます。
- **呪文、練習場、ページの確認（0.5.0から）。** 書庫では、仕事のよい習慣を「呪文」として仲間に教えられます。練習場では、成績に響かない形で仲間や呪文を試せます。宝物庫では、仲間が作ったページの画像を見て、その上にメモを書けます。
- **Windows 版デスクトップアプリ（0.5.0から）。** ダブルクリックで遊べます。アプリに署名が付くまでは、新しい版が出てもお知らせとリンクだけを表示します。くわしくは [desktop/README.md](desktop/README.md)（英語）。

見た目はゲームでも、中身は **実績に応じて権限を広げる仕組み** です。最初は全員が見習いです。確かな勝ちを重ねると任せられることが増え、雑な仕事が続くと呪いで階級が下がります。権限はプロンプトのお願いではなく、アダプタが守らせます。自分の戦いを自分で採点する仲間はいません。

## はじめかた

Node.js **22.18 以降**が必要です。実行時の依存パッケージはありません。

```bash
npx fantasy-code-rpg play --demo
```

模擬の仲間といくつかのクエストが入った練習用ギルドが始まります。表示されたリンクをブラウザで開いてください。

`fcrpg` コマンドを入れる場合:

```bash
npm install -g fantasy-code-rpg
fcrpg play --demo
```

ターミナルだけのデモを見る場合:

```bash
npx fantasy-code-rpg demo
```

### 自分のプロジェクトで遊ぶ

```bash
cd your-project
fcrpg init
fcrpg doctor                 # Claude Code、Codex、Gemini CLI、API キーを探す
fcrpg setup                  # 案内つきの準備。--yes で最初のパーティを組む
fcrpg play                   # ブラウザのギルド準備へ。練習モードもあります
```

仲間を自分で選んで、送り出すこともできます。

```bash
fcrpg recruit Aria --adapter claude-code --job fighter --mp 200 --refill 5
fcrpg recruit Cass --adapter anthropic-api --job cleric --billing api
fcrpg fund 5                                  # 5 G = API 予算 5 ドル
fcrpg lore "We use pnpm. Never edit /legacy."   # みんなが知っておくこと

fcrpg request "メールが空だとログイン画面が落ちる"   # 受付係がクエストにする
fcrpg battle q1
fcrpg keep <battle-id>       # 宝物庫：成果を自分のプロジェクトに入れる
fcrpg undo <battle-id>       # または捨てる（パーティの負けになります）
```

クエストを細かく手で書くこともできます。

```bash
fcrpg spawn bug-42 --name "Login crashes on empty email" --kind goblin --level 3 \
  --criteria "fix: empty email shows a validation error" \
  --criteria "test: a regression test covers it" \
  --check "test=pnpm test -- login" --guard "pnpm test" \
  --battlefield "src/**,test/**"
```

戦闘は、毎回プロジェクトのコピーの中で行われます。あなたが「残す」を選ぶまで、元のフォルダには触れません。

### 開発に参加する人向け

```bash
git clone https://github.com/ishboogoo/fantasy-code-rpg.git
cd fantasy-code-rpg
npm install
npm test
npm run typecheck
node src/cli.ts play --demo
```

Node が TypeScript をそのまま実行します。公開用の `dist/` は `npm run build` で作ります。

## 遊んで、参加して、感想を聞かせてください

クエストをひとつ遊び、町を歩いて、よかったところと引っかかったところを教えてください。日本語で大丈夫です。

- **遊んでみる。** `npx fantasy-code-rpg play --demo` を試し、慣れたら本物のプロジェクトで。
- **感想を送る。** [Issue](https://github.com/ishboogoo/fantasy-code-rpg/issues) か [Discussions](https://github.com/ishboogoo/fantasy-code-rpg/discussions) へ。スクリーンショット、戦いの話、「ここが分からなかった」という一言も助かります。投稿には **#fcrpg** を付けてください。
- **仲間や敵をシェアする。** アート工房で作り、共有コードを書き出して投稿すれば、ほかの人も迎えられます。
- **プルリクエストを送る。** [CONTRIBUTING.md](CONTRIBUTING.md)（英語）を読み、はじめての人は [good first issue](https://github.com/ishboogoo/fantasy-code-rpg/contribute) から。担当したい Issue に「I'll take this」と書くと、メンテナが割り当てます。数日詰まったら、そう書いて手放して大丈夫です。
- **デザインを送る。** [docs/ART_GUIDE.md](docs/ART_GUIDE.md)（英語）を読み、**🧝 Hero design** か **👾 Enemy design** の Issue を開いてください。スケッチと言葉だけで十分です。
- **とくに探しています。** Codex と Gemini CLI を試してくれる人、ドット絵やチップチューンを作る人、5つの知識レベルの感想をくれる人。

設計の計画: **[docs/DESIGN_PLAN.md](docs/DESIGN_PLAN.md)** · 決めたこと: **[docs/DECISIONS.md](docs/DECISIONS.md)** · 全ルール: **[docs/WORLD.md](docs/WORLD.md)** · 作りの説明: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** · アートの手引き: **[docs/ART_GUIDE.md](docs/ART_GUIDE.md)** · これからの予定: **[ROADMAP.md](ROADMAP.md)**（いずれも英語）

## 操作方法

昔の家庭用RPGのように、キーボードで遊べます。マウスも使えます。

| キー | すること |
|---|---|
| 矢印キー ↑ ↓ ← → | メニューの ▶ を動かす。ギルドの町では歩く。クエスト掲示板では ← → でクエストを替える |
| Enter または Z | 決定する、建物に入る、クエストを開く |
| Esc または X | もどる |
| B | 戦闘へ |
| S | パーティ画面を開く |
| M | ワールドマップを開く |
| P | 画面のスクリーンショットを撮る |

## ひと目でわかる世界

| ゲーム | 実際のもの |
|---|---|
| 仲間 | エージェント。ひとつの CLI か API につながった、ひとつのモデル |
| ジョブ | 役割。ファイター（作る）· メイジ（設計）· クレリック（レビューとテスト）· シーフ（デバッグ）· バード（文書） |
| 階級 T0→T4 | 権限。読む → 書く → コマンドを実行 → ネットワークとプルリクエスト → マージと仲間の招集 |
| 敵と HP | 仕事と、その達成条件 |
| ゴールドと MP | API の料金（ドル）と、宿屋で回復する定額プランの利用枠 |
| 知識レベル | 同じ戦いの説明のしかた。ビギナーからハードコアまで |

## 見た目だけのゲームにしない3つのルール

1. **自分で採点しない。** 仲間が自分の戦いを判定することはありません。テスト、CI、別の仲間、または人が判定します。
2. **権限はアダプタが守らせる。** それぞれの CLI が持つサンドボックスと、使える道具の制限を使います。「しないで」と頼むだけでは権限管理になりません。
3. **信頼はジョブごと。** すぐれたファイターが、そのまま信頼できるクレリックになるわけではありません。

## コード署名について

Windows 版アプリには、まだ署名がありません。くわしくは [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md)（英語）。

## 状態と安全性

**v0.4.0、アルファ版です。** ブラウザのギルド、町、戦闘、アート工房、ワールドマップ、トロフィー、レイドが遊べます。0.5.0からは、Windows 版アプリ、呪文、練習場、ページの確認が加わります。

- Claude Code は実際の環境で確認済みです。Codex と Gemini CLI は公式文書にあるフックに沿って作っていますが、実際の環境での確認はまだです。それまでは低い階級で使ってください。
- 仲間は、プロジェクトの git のコピーの中で働きます。
- プロジェクトに付いてきたAIアプリの設定は、そこで `fcrpg trust` を実行するまで使われません。
- `.fcrpg/` は git に入れないでください（`.gitignore` 済み）。記録にコードや出力が残ることがあります。
- 壊れても困らないプロジェクトから始めてください。
- 脆弱性は公開の Issue ではなく、GitHub の Security → Report a vulnerability から報告してください。くわしくは [SECURITY.md](SECURITY.md)（英語）。

## クレジット

- ドット文字のフォント: [DotGothic16](https://github.com/fontworks-fonts/DotGothic16)（DotGothic16 Project Authors、SIL Open Font License 1.1）。
- アートは、このゲームのために AI 画像ツールとコードで作りました（[キャラクターの制作記録（英語）](docs/character-art-journey.md)）。`assets/generators/`、`assets/scenes/`、`assets/sprites/` にあります。
- このゲームは、影響を受けた16ビット時代のRPGへの敬意を込めて作っています。それらの制作者とは関係がなく、公認も受けていません。

## ライセンス

MIT。[LICENSE](LICENSE) を見てください。

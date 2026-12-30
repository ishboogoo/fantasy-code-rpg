# Fantasy Code RPG

[English](README.md) | 日本語

**AIエージェントのパーティのための、90年代RPG風ハーネスです。信頼できる働きを重ねたエージェントだけが、少しずつ自律を得ます。**

ゲームの名前は *Fantasy Code RPG*、コマンドは `fcrpg` です。

Claude Code、Codex、Gemini CLI、各種 API のモデルを酒場で仲間にします。仕事はモンスター、達成条件はその HP です。最初は全員が見習い（Novice）で、ファイルを読むことと提案だけができます。勝ちを重ねると昇格し、ファイルの変更、コマンド実行、プルリクエスト、パーティの指揮へと権限が広がります。雑な仕事が続くと、呪いによって階級が下がります。

見た目は 16ビット RPG ですが、中身は **実績に応じて権限を広げる仕組み** です。プロンプトではなく、ハーネス自身が権限を守ります。

## インストール

Node.js 22.18 以降が必要です。実行時の依存パッケージはありません。

```bash
npx fantasy-code-rpg demo     # 模擬パーティで 40 戦するデモ
```

`fcrpg` コマンドを入れる場合:

```bash
npm install -g fantasy-code-rpg
fcrpg demo
```

ブラウザで遊ぶ:

```bash
fcrpg play --demo             # 練習用ギルド。表示されたリンクを開く
```

ゲーム内の表示は英語と日本語に切り替えられます。

## 最初のクエスト

自分のプロジェクトで始める例です。コマンドとファイル名はそのまま使います。

```bash
cd your-project
fcrpg init
fcrpg recruit Aria --adapter claude-code --job fighter --mp 200 --refill 5
fcrpg recruit Cass --adapter anthropic-api --job cleric --billing api
fcrpg fund 5                                  # 5 G = API 予算 5 ドル
fcrpg lore "We use pnpm. Never edit /legacy."

fcrpg request "Login crashes when the email field is empty"   # 受付係がクエストを書く
fcrpg plan q1                 # 作戦室。ストーリーでは自動
fcrpg battle q1
fcrpg keep <battle-id>        # 宝物庫で成果を受け取る
fcrpg undo <battle-id>        # または捨てる（パーティの負けになる）
```

手でクエストを書くこともできます。

```bash
fcrpg spawn bug-42 --name "Login crashes on empty email" --kind goblin --level 3 \
  --criteria "fix: empty email shows a validation error" \
  --criteria "test: a regression test covers it" \
  --check "test=pnpm test -- login" --guard "pnpm test" \
  --battlefield "src/**,test/**"
```

各戦闘はプロジェクトのコピー（git worktree）で行われ、あなたが Keep するまで作業フォルダには触れません。

## 仲間への引き継ぎ

**クエスト進行表**からクエストを選び、**年代記**を開きます。共有する依頼文の行や前提クエストを選び、ファイルを確認して新しいフォルダーに保存します。確認した `Handoff.md` を仲間や別のエージェントに渡せます。Obsidian ではこのフォルダーを新しい保管庫として開き、`Route.canvas` を選択してください。ゲームは何も送信しません。戦闘、審査、採用には引き続き通常の確認が必要です。[引き継ぎの詳細（英語）](docs/ARCHITECTURE.md#portable-chronicle)

**ギルドが初めてなら** 新しいゲームのタイトルで「ビギナー」を選びましょう。設定から「ビギナー」や「アプレンティス」にも切り替えられます。各部屋の「ヘルプ」で次の手順を確認できます。ギルド設定で練習用の仲間を追加してみましょう。すでに使っている本物のAIも残るので、誰を選ぶか確認してください。

受付で「はい、相談する」を選ぶと円卓会議で考えを整理できます。もう決まっていれば「いいえ、依頼を書く」を選びます。始める前に目標と費用を確認しましょう。許可が必要なファイル変更には引き続き確認が入ります。宝物庫で何を受け取るかは自分で決めます。

**返事を持ち帰るには** ビギナーとアプレンティスでは「クエスト一覧 → メモを渡す」を開き、質問に一つずつ答えます。保存後に「返事を頼む」を選び、確認済みの `Handoff.md` と依頼文を相手に渡します。同じクエストの「返事 → 返事を持ち帰る」で返事を貼り付けるか、ファイルを開きます。他のレベルでは「クエスト進行表 → 年代記」と「届いた報告」を使います。保存前に内容を読んでください。

各項目を別の人に確認してもらい、結果を記録します。自分用のメモに残す、見送る、あとで決める、のいずれかを選べます。残したクエスト案は下書きとして編集できます。確認方法と元のクエストを先に終えるかを決め、内容を読んでから一覧への追加を選びます。作業は自動で始まりません。[返事の書式と制限（英語）](docs/ARCHITECTURE.md#returning-to-the-guild)

## 安全性

これはアルファ版です。Claude Code は実機（2.1.309）で確認済みです。Codex と Gemini CLI は文書化されたフックに沿っていますが、実機での確認はまだです。それまでは低い階級で使ってください。

- 権限はアダプタと門番（Gatekeeper）が強制します。「しないで」と頼むだけでは権限管理になりません。
- プロジェクトに付いてきたAIアプリの設定は、`fcrpg trust` で信頼するまで使われません。
- 仲間が自分の戦いを採点することはありません。テスト、別の仲間、またはあなたが判定します。
- `.fcrpg/` は git に入れないでください（`.gitignore` 済み）。巻物にコードや出力が残ることがあります。
- 壊しても困らないリポジトリから始めてください。
- 脆弱性は公開 Issue ではなく、GitHub の Security → Report a vulnerability から報告してください。詳しくは [SECURITY.md](SECURITY.md)。

階級の目安: T0 読むだけ → T1 ファイル変更 → T2 コマンド → T3 ネットワークと PR → T4 マージと仲間の招集。

## 貢献のしかた

このプロジェクトは公開で作っています。最初の一歩は [good first issue](https://github.com/ishboogoo/fantasy-code-rpg/contribute) です。進め方は [CONTRIBUTING.md](CONTRIBUTING.md) にあります。

1. [ROADMAP.md](ROADMAP.md) か `quest:slime` などの Issue を見る
2. Issue に「I'll take this」と書く。担当はメンテナが割り当てます
3. 数日詰まったら、そう書いて手放して大丈夫です

ヒーローやモンスターのデザインも募集しています。[docs/ART_GUIDE.md](docs/ART_GUIDE.md) を読み、**🧝 Hero design** または **👾 Enemy design** の Issue を開いてください。スケッチと言葉だけで十分です。

質問やヒーローカードは [Discussions](https://github.com/ishboogoo/fantasy-code-rpg/discussions) へ。スクリーンショットには **#fcrpg** を付けてください。

英語版 README に、コマンド一覧・操作方法・世界観の表があります。

## クレジット

- アートは、このゲームのために AI 画像ツールとコードで作りました（[キャラクターの制作記録（英語）](docs/character-art-journey.md)）。`assets/generators/`、`assets/scenes/`、`assets/sprites/` にあります。

## ライセンス

MIT。[LICENSE](LICENSE) を見てください。

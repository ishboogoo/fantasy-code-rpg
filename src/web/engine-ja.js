// Japanese for what the game itself says from the server: results at the Vault, Guild Setup, gear, monster
// traits and short messages. The server speaks English; the browser swaps the words here, so a new English
// message still shows (in English) until its Japanese is added. Quest text and heroes' own words are never touched.
(function () {
  // [English, Japanese]. In the English, {x} is any run of words kept as it is; the Japanese puts it where it belongs.
  var SAYS = [
    // The result of a battle
    ['Tests confirmed: {a}.', 'チェックで確認済み：{a}。'],
    ['No judge is free (heroes never grade their own work), so you decide {a}.', '手の空いた審判がいないため（自分の仕事は自分で採点しません）、{a}はあなたが判断します。'],
    ["Judge {a} couldn't finish: {b}.", '審判の{a}は最後まで判定できませんでした：{b}。'],
    ['Judge {a} returned unreadable output.', '審判の{a}の返事は読み取れませんでした。'],
    ['Judges split on {a}; check it yourself at the Treasure Vault.', '{a}は審判の意見が割れました。宝物庫で確かめてください。'],
    ['Waiting for you to confirm: {a}.', 'あなたの確認待ち：{a}。'],
    ["You said no to {a} request(s), so this counts as a retreat, not a loss.", 'あなたが{a}件の頼みを断ったので、負けではなく撤退として数えます。'],
    ['The checks also pass on the old code with the new or changed tests ({a}), so they don\'t show that this change works. That\'s normal when code is only being rebuilt.', '新しいテスト（{a}）は、変更前のコードでも通りました。この変更が効いている証拠にはなりません。中身を組み直しただけのときは、ふつうのことです。'],
    // Guild Setup
    ['{a} is installed but not signed in.', '{a}は入っていますが、サインインしていません。'],
    ['{a} is installed and signed in.', '{a}は入っていて、サインイン済みです。'],
    ['{a} is installed and an API key is set. The key value is never shown.', '{a}は入っていて、APIキーも設定済みです。キーの中身は表示しません。'],
    ['{a} is installed and a login or API key is present.', '{a}は入っていて、サインインかAPIキーがあります。'],
    ['{a} is installed but did not answer --version.', '{a}は入っていますが、呼びかけ（--version）に答えません。'],
    ['Version check passed; no model tokens were used.', '動作を確かめました。AIの利用量は使っていません。'],
    ['{a} is not on PATH.', '{a}がこのパソコンに見つかりません。'],
    ['{a} hit a usage limit.', '{a}は利用の上限に達しています。'],
    ['No {a} is set.', '{a}が設定されていません。'],
    ['{a} is set. Test Connection verifies it without spending tokens.', '{a}は設定済みです。接続テストなら、AIの利用量を使わずに確かめられます。'],
    ['The key was rejected.', 'キーが受け付けられませんでした。'],
    ['The provider says the quota or rate limit is used up.', '接続先によると、利用枠か回数の上限に達しています。'],
    ['The provider returned HTTP {a}.', '接続先からエラー（HTTP {a}）が返りました。'],
    ['Could not reach {a}: {b}', '{a}につながりません：{b}'],
    ['The key works. This check lists models and spends no tokens.', 'キーは使えます。この確認ではAIの利用量を使いません。'],
    ['Then run `codex login`, or set CODEX_API_KEY.', 'そのあと `codex login` を実行するか、CODEX_API_KEY を設定します。'],
    ['Then run `gemini` and sign in, or set GEMINI_API_KEY.', 'そのあと `gemini` を実行してサインインするか、GEMINI_API_KEY を設定します。'],
    ['Then run `claude auth login`.', 'そのあと `claude auth login` を実行します。'],
    ['Or set CODEX_API_KEY (or OPENAI_API_KEY) for API billing. Then: fcrpg test codex', '従量払いなら CODEX_API_KEY（または OPENAI_API_KEY）を設定。そのあと：fcrpg test codex'],
    ['Run `gemini` and sign in with Google, or set GEMINI_API_KEY (or GOOGLE_API_KEY). Then: fcrpg test gemini-cli', '`gemini` を実行してGoogleでサインインするか、GEMINI_API_KEY（または GOOGLE_API_KEY）を設定。そのあと：fcrpg test gemini-cli'],
    ['Paste a fresh key, or export it again, then Test Connection.', '新しいキーを貼るか、設定し直してから、接続テストをしてください。'],
    ['Wait for the quota to refill, raise the limit, or switch to another ready provider.', '枠が回復するのを待つか、上限を上げるか、準備のできた別の接続先に替えてください。'],
    ['Wait for the quota to refill, then Test Connection.', '枠が回復するのを待ってから、接続テストをしてください。'],
    ['Wait for the subscription quota to refill, then try again.', '契約の枠が回復してから、もう一度試してください。'],
    ['Wait for the Codex quota to refill, then run fcrpg test codex.', 'Codexの枠が回復してから、fcrpg test codex を実行してください。'],
    ['Reinstall the CLI, then Test Connection.', '入れ直してから、接続テストをしてください。'],
    ['Try Test Connection again in a minute.', '1分ほど待って、もう一度接続テストをしてください。'],
    ['Check the key and the network, then Test Connection.', 'キーとネットワークを確かめてから、接続テストをしてください。'],
    ['Check the network, then Test Connection.', 'ネットワークを確かめてから、接続テストをしてください。'],
    ['Use Test Connection to confirm the key.', '接続テストでキーを確かめてください。'],
    ['Export it, or paste the key in Guild Setup.', '環境変数に設定するか、この画面にキーを貼ってください。'],
    ['Recruit a hero on this connection.', 'この接続先で仲間を迎えられます。'],
    ['Recruit a {a} hero.', '{a}の仲間を迎えられます。'],
    ['Practice Mode: simulated heroes, no CLI or key required.', '練習モード：練習用の仲間です。AIアプリもキーもいりません。'],
    ['Practice Mode lets you walk Guild Town and fight demo quests.', '練習モードで、町を歩いたり、練習用のクエストで戦ったりできます。'],
    ['Simulated heroes spend no Gold and no MP.', '練習用の仲間は、ゴールドもMPも使いません。'],
    ['Use Practice Mode now, then wire a real provider when you are ready.', 'まずは練習モードで。準備ができたら、本物のAIをつなぎましょう。'],
    ['No CLI or API is ready yet, so nobody hits a dead end: start in Practice / Demo Mode.', 'まだ使えるAIがありません。練習モードなら、すぐに始められます。'],
    ['Install a coding CLI or paste an API key, then run Guild Setup again.', 'AIアプリを入れるかAPIキーを貼って、もう一度ギルド準備を開いてください。'],
    ['Heroes come from more than one AI company, so the Council and Pincer can compare independent work.', '仲間が複数のAI会社から来ているので、評議会やはさみうちで、別々の仕事を比べられます。'],
    ['Only one AI company is ready, so judging is less independent. Wiring a second provider later will help.', '使えるAI会社がひとつだけなので、判定の独立性は低めです。あとでもう一社つなぐと良くなります。'],
    ['CLI heroes spend MP (subscription quota). API heroes spend Gold.', 'AIアプリの仲間はMP（契約の枠）を、APIの仲間はゴールドを使います。'],
    ['Only APIs are ready. API heroes can plan and review; they cannot change files yet. Practice Mode or a coding CLI covers building.', '使えるのはAPIだけです。APIの仲間は計画と確認ができますが、まだファイルは変更できません。作る仕事には、AIアプリか練習モードを使ってください。'],
    ['Fighters change files, so a coding CLI is the best fit.', 'ファイターはファイルを変更するので、AIアプリが向いています。'],
    ['Mages plan and research.', 'メイジは計画と調査をします。'],
    ['Clerics review and test, and a second AI company makes judging fair.', 'クレリックは確認とテストをします。別のAI会社だと判定が公平になります。'],
    ['Thieves scout and debug.', 'シーフは偵察とデバッグをします。'],
    ['Bards write docs.', 'バードは文書を書きます。'],
    ['{a} uses subscription quota (MP), not Gold.', '{a}はゴールドではなく、契約の枠（MP）を使います。'],
    ['{a} is pay-as-you-go and spends Gold.', '{a}は使った分だけの支払いで、ゴールドを使います。'],
    // Choosing a party
    ['Reliable: wins most quests ({a}% trust)', '頼れる：たいてい勝つ（信頼{a}%）'],
    ['Not yet trusted to run commands', 'まだコマンドの実行を任されていない'],
    ['Not yet trusted to change files', 'まだファイルの変更を任されていない'],
    ['Clerics are trained to check work', 'クレリックは確認の専門家'],
    ['Still a Novice: their second opinion counts for less', 'まだ見習いなので、意見の重みは小さめ'],
    ['Recently demoted: recovering trust', '最近降格したばかり。信頼を取り戻し中'],
    ['Uses a subscription, so it costs no gold', '契約の枠を使うので、ゴールドはかからない'],
    ['Pay-per-use and the treasury is low', '使った分だけの支払いで、金庫の残りが少ない'],
    ['Nobody is leading. Pick one hero to do the main work.', 'リーダーがいません。中心になる仲間を選んでください。'],
    ["{a} can't fight right now (resting, out of MP, or not trusted with this tool yet).", '{a}はいま戦えません（休憩中か、MP切れか、まだ任されていない道具です）。'],
    ['{a} and {b} come from the same AI company. A judge from a different one catches more mistakes.', '{a}と{b}は同じAI会社です。別の会社の審判のほうが、まちがいに気づきます。'],
    ["Every hero who could judge comes from the same AI company as the party, so the judging won't be fully independent. A Codex or Gemini hero would fix that.", '審判になれる仲間がみな、戦う仲間と同じAI会社なので、判定は完全には独立しません。CodexかGeminiの仲間がいれば解決します。'],
    // Short messages
    ['Save-point command: {a}.', 'セーブポイントの指示を出しました。'],
    ['Reinforcements appeared.', '増援が現れました。'],
    ['The enemy is already in its final form.', '敵はもう最後の姿です。'], ['The enemy reveals its true form.', '敵が真の姿を現しました。'],
    ['{a} casts Mend.', '{a}が修復の術をとなえました。'], ['{a} powers up.', '{a}がパワーアップしました。'],
    ['Approved {a}.', '「{a}」を承認しました。'], ['Written by {a}.', '{a}がまとめました。'], ['Noted.', '書きとめました。'],
    ['The party sets out.', 'パーティが出発しました。'],
    ['{a} joins the guild as a veteran on probation.', '{a}が、ためしの古参としてギルドに加わりました。'], ['{a} joins the guild!', '{a}がギルドに加わりました！'], ['{a} join the guild.', '{a}がギルドに加わりました。'],
    ["The card shows the hero's sprite again.", 'カードの絵を元に戻しました。'], ['Card art set.', 'カードの絵を設定しました。'],
    ['{a} saved locally. The key is not shown again.', '{a}をこのパソコンに保存しました。もう表示されません。'],
    ['Practice Mode: simulated heroes join the guild.', '練習モード：練習用の仲間が加わりました。'], ['The practice heroes are already here.', '練習用の仲間はもういます。'], ['The starter heroes are already here.', 'はじめの仲間はもういます。'],
    ['{a} is in the guild.', '{a}がギルドに加わりました。'], ['{a} is ready to preview.', '{a}をプレビューできます。'], ['Share code ready.', '共有コードができました。'],
    ['You trust this project.', 'このプロジェクトを信頼しています。'], ["This project isn't trusted.", 'このプロジェクトは信頼されていません。'],
    ['Allowed, just this once.', '今回だけ許可しました。'], ['Denied.', '許可しませんでした。'], ['Handed over.', '引き継ぎました。'], ['Saved.', '保存しました。'],
    ['Nothing to keep: the battle changed no files.', '受け取るものはありません。この戦いで変わったファイルはありませんでした。'],
    ['Kept: {a} save point(s) merged from {b}.', '受け取りました（セーブポイント{a}件）。'],
    ['A battle is under way. Its results are saved when it ends; try again then.', '戦闘中です。結果は終わると保存されます。そのあとでもう一度どうぞ。'],
    ['A battle is already under way.', 'もう戦闘が始まっています。'],
    ['Write at least one note first.', '先にメモを1つ以上書いてください。'],
    ['That result no longer waits at the Treasure Vault.', 'その成果はもう宝物庫にありません。'],
    ['Two approaches wait. Keep one of them first, or undo both.', '二つのやり方が待っています。先にどちらかを受け取るか、両方取り消してください。'],
    ['A battle for this quest still waits at the Treasure Vault. Keep or undo it first.', 'このクエストの成果がまだ宝物庫にあります。先に、受け取るか取り消してください。'],
    ['{a} is waiting at the Treasure Vault. Keep or undo battle {b} first.', '「{a}」の成果が宝物庫で待っています。先に、受け取るか取り消してください。'],
    ['Bringing the installed packages along…', 'インストール済みのパッケージを運んでいます…'],
    ['Still bringing them: {a} files so far. After 3 minutes the battle goes on without them.', 'まだ運んでいます（いま{a}ファイル）。3分たつと、パッケージなしで戦闘を続けます。'],
    ['The battle goes on without them.', 'パッケージなしで戦闘を続けます。'],
    ['These installed packages didn\'t come along: {a}. A check that needs them fails.', '次のパッケージは運べませんでした：{a}。これを使うチェックは失敗します。'],
    ['Heroes never get your {a}, because it can hold passwords. A check that needs it fails.', '{a}にはパスワードが入っていることがあるため、仲間には渡しません。これを使うチェックは失敗します。'],
    ['This project uses git submodules, and a battle\'s copy has none of their files. A check that needs them fails.', 'このプロジェクトはgitのサブモジュールを使っています。戦闘用のコピーにはその中身がないため、これを使うチェックは失敗します。'],
    ['These packages couldn\'t come along, so a check that needs them will fail: {a}', '次のパッケージは運べませんでした。これを使うチェックは失敗します：{a}'],
    ['Trying the new tests on the old code…', '新しいテストを、変更前のコードで試しています…'],
    ['No picture of {a}: this computer has no Chrome, Edge, Chromium or Brave.', '{a}の画像なし：このパソコンにChrome、Edge、Chromium、Braveがありません。'],
    ['No picture of {a}: it only works after its own build step.', '{a}の画像なし：このページは、組み立ての手順を終えてから動きます。'],
    ['No picture of {a}: it couldn\'t be opened.', '{a}の画像なし：ページを開けませんでした。'],
    ['it opened without errors', 'エラーなしで開きました'],
    ['it reports an error: {a}', 'エラーが出ています：{a}'],
    ['it asks for a file that isn\'t there: {a}', 'ないファイルを読もうとしています：{a}'],
    ['it shows nothing at all', '何も表示されません'],
    ['on a phone it runs off the side of the screen (the widest part is {a})', 'スマホでは画面の横にはみ出します（いちばん広い所は{a}）'],
    ['it didn\'t finish loading within {a} seconds', '{a}秒たっても読み込みが終わりませんでした'],
    ['It also wants things from the internet that couldn\'t be loaded here ({a}), so its looks can\'t be judged from this', 'インターネットの{a}が必要でしたが、ここでは読み込めなかったので、見た目はこれだけでは判断できません'],
    ['{a} is already defeated.', '「{a}」はもう討伐済みです。'], ['{a} is already in battle.', '「{a}」はもう戦闘中です。'],
    ['Answer its questions first.', '先に質問に答えてください。'], ['A Sphinx blocks the road: answer its questions first.', 'スフィンクスが道をふさいでいます。先に質問に答えてください。'],
    ['Approve its victory conditions first.', '先に勝利条件を承認してください。'],
    ['The guild is paused. No battle can start until fcrpg resume.', 'ギルドは休止中です。fcrpg resume で再開するまで、戦闘は始められません。'],
    ['Tell the Clerk what you want first.', '先に、やってほしいことを受付係に伝えてください。'],
    ['No such quest.', 'そのクエストは見つかりません。'], ['No such hero.', 'その仲間は見つかりません。'], ['No such question.', 'その質問は見つかりません。'],
    ["That hero isn't allowed to do it either.", 'その仲間にも、まだ許されていません。'],
    ['That file is too large (2 MB at most).', 'ファイルが大きすぎます（2MBまで）。'], ['That image is over 2 MB. Try a smaller one.', '画像が2MBを超えています。小さいものを選んでください。'],
    ['Card art must be a PNG, JPEG, GIF or WebP image.', 'カードの絵は、PNG・JPEG・GIF・WebPにしてください。'],
    ["This picture doesn't carry a hero. Use a card made with Share card in the Tavern.", 'この絵には仲間が入っていません。酒場の「カードを共有」で作ったカードを使ってください。'],
    ["That isn't a Fantasy Code RPG hero file.", 'Fantasy Code RPGのヒーローカードではありません。'],
    ['{a} has not been earned yet.', '{a}はまだ手に入れていません。'],
    ['The treasury is empty.', '金庫が空です。'], ['{a} is out of MP. Rest at the Tavern.', '{a}はMP切れです。酒場で休ませましょう。'],
    ['Pick an API provider first.', '先に接続先を選んでください。'], ['Unknown AI connection.', 'そのAIのつなぎ先は使えません。'],
    ['{a} equips {b}.', '{a}は{b}をそうびした。'], ['{a} unequips weapon.', '{a}は武器をはずした。'], ['{a} unequips armor.', '{a}はよろいをはずした。'], ['{a} unequips accessory.', '{a}はアクセサリをはずした。'],
    // The Library
    ['That file is too large to be a spell.', 'そのファイルは、呪文にするには大きすぎます。'],
    ["That isn't a spell. A spell starts with a header between two --- lines that gives its name.", 'それは呪文ではありません。呪文は、名前を書いた見出しを --- の行ではさんで始まります。'],
    ['The spell has no name.', '呪文に名前がありません。'],
    ['The spell has no text.', '呪文に本文がありません。'],
    ['That spell is too long for a hero to carry ({a} characters; the most is {b}). Short ones work better.', 'その呪文は長すぎて、仲間が持っていけません（{a}文字。上限は{b}文字）。短いほうがよく効きます。'],
    ['That spell code is damaged. Copy the whole code and try again.', '呪文のコードが壊れています。全部をコピーして、もう一度試してください。'],
    ['The Library has no spell called {a}.', '書庫に「{a}」という呪文はありません。'],
    ['This spell changed while you were reading it. Read it again first.', '読んでいるあいだに、この呪文が変わりました。先にもう一度読んでください。'],
    ['{a} belongs to the Library and stays there.', '「{a}」は書庫のものなので、棚に残ります。'],
    ['{a} is sealed. Read it and open it first.', '「{a}」は封印されています。先に読んで、封を解いてください。'],
    ['{a} already knows {b}.', '{a}はもう「{b}」を知っています。'],
    ["{a} doesn't know {b} yet.", '{a}はまだ「{b}」を知りません。'],
    ['{a} is another branch of the same spell. Put it away first.', '「{a}」は同じ呪文の別の枝です。先にそちらをしまってください。'],
    ['{a} already has {b} spells ready. Put one away first.', '{a}はもう呪文を{b}つ準備しています。先にひとつしまってください。'],
    ['{a} learned {b}.', '{a}は「{b}」を覚えました。'],
    ['{a} has {b} ready.', '{a}は「{b}」を準備しました。'],
    ['{a} puts {b} away.', '{a}は「{b}」をしまいました。'],
    ['{a} forgets the spell.', '{a}は呪文を忘れました。'],
    ['{a} is open.', '「{a}」の封を解きました。'],
    ['{a} is on the shelf.', '「{a}」を棚に置きました。'],
    ['Share code ready.', '共有コードができました。'],
    ['{a} left the shelf.', '「{a}」を棚から下ろしました。'],
    ['The wizard lost his thread. Try again, or write it yourself.', '師匠の考えがまとまりませんでした。もう一度試すか、自分で書いてください。'],
    ['The guild is paused. The wizard answers after fcrpg resume.', 'ギルドは休止中です。fcrpg resume のあと、師匠が答えます。'],
    ['The wizard speaks through one of your heroes, and none of them has a real AI yet. You can write the spell yourself.', '師匠は仲間の声を借りて話しますが、本物のAIにつながった仲間がまだいません。自分で書くことはできます。'],
    ['Give the spell a name.', '呪文に名前をつけてください。'],
    ['The shelf already has a spell called {a}. Pick another name, or make a version of that one.', '棚にはもう「{a}」という呪文があります。別の名前にするか、その呪文の版を作ってください。'],
    ['Say in one line what is different.', 'どこがちがうか、1行で書いてください。'],
    ['It still says the same as the spell it came from.', 'もとの呪文と、まだ同じことが書いてあります。'],
    ["{a} isn't yours to change. Make your own version of it.", '「{a}」はあなたの呪文ではないので、書きかえられません。自分の版を作ってください。'],
    ['The wizard has answered.', '師匠が答えました。'],
    ['Say what went wrong.', '何が起きたか書いてください。'],
    ['Counted as a lost battle for {a}.', '「{a}」の負けとして数えました。'],
    ["Sharing isn't open yet.", '共有はまだ開いていません。'],
    // The Sparring Ground
    ['A match is on at the Sparring Ground. Let it finish first.', '練習場で試合中です。先に終わるのを待ってください。'],
    ['A battle is under way. The Sparring Ground opens again when it ends.', '戦闘中です。終わると練習場がまた開きます。'],
    ['A match is already on.', 'もう試合が始まっています。'],
    ['The guild is paused. No match can start until fcrpg resume.', 'ギルドは休止中です。fcrpg resume で再開するまで、試合は始められません。'],
    ['This match takes a different number of AI runs than the screen said. Look again, then start it.', 'この試合に必要なAIの回数は、画面に出ていた数とちがいます。もう一度見てから始めてください。'],
    ['There is no such sparring quest.', 'その練習のお題はありません。'],
    ['A match is for one or two heroes.', '試合はヒーローひとりかふたりです。'],
    ['Pick two different heroes.', 'ちがうヒーローをふたり選んでください。'],
    ['Pick the first spell too.', '先に、ひとつめの呪文も選んでください。'],
    ['Those two spells are the same, word for word.', 'そのふたつの呪文は、一字一句同じです。'],
    ["A practice hero plays back a prepared fight and can't read spells. Pick a hero with a real AI.", '練習用のヒーローは用意された戦いを演じるだけで、呪文は読めません。本物のAIのヒーローを選んでください。'],
    ['{a} runs a command of your own, so the Sparring Ground can\'t hold it to its rules.', '{a}はあなたのコマンドを動かすので、練習場の決まりでは抑えられません。'],
    ['{a} is connected by an API key and can\'t change files yet.', '{a}はAPIキーでつながっていて、まだファイルを変更できません。'],
    ['{a} is out of MP. Let them rest first.', '{a}はMP切れです。先に休ませてください。'],
    ['{a} is paid per use, and the treasury is empty.', '{a}は使った分だけ料金がかかりますが、金庫が空です。'],
    ['The guild was paused.', 'ギルドは休止されました。'],
    ['Only the player starts a match.', '試合を始められるのはプレイヤーだけです。'],
    ['The match begins.', '試合が始まります。'],
    ['The game has no record of making this guild on this computer, so its heroes and quests may have come with the project. Look them over, then trust the project: fcrpg trust (or Settings, Trust this project).', 'このパソコンで、このギルドを作った記録がありません。仲間やクエストは、プロジェクトといっしょに来たのかもしれません。確かめてから、プロジェクトを信頼してください：fcrpg trust（または設定の「このプロジェクトを信頼」）。'],
    ['Only a spell you made can go on the shared shelf.', 'みんなの棚に置けるのは、あなたが作った呪文だけです。'],
    ['The Library looks at the shared shelf.', '書庫がみんなの棚を見ます。'],
    ['The Library stays offline.', '書庫はオフラインのままです。'],
    ["The shared shelf didn't answer. The copy on this computer still works.", 'みんなの棚が応答しませんでした。このパソコンにある控えは、まだ使えます。'],
    ['The shared shelf is too large to read.', 'みんなの棚は大きすぎて読めません。'],
    ["That isn't a shared shelf this version of the game can read.", 'この版のゲームでは読めない共有の棚です。'],
  ];
  var GEAR = {
    'weapon-typecheck': ['型見の剣', '番のあとに、名前や形の食いちがいを調べます。', 'tsconfig.json があれば tsc --noEmit を実行。'],
    'weapon-tests': ['試しの刃', '番のあとに、プロジェクトのテストを実行して確かめます。', 'package.json に test があれば npm test を実行。'],
    'armor-tight': ['細身の鎖かたびら', '変更を小さく保ち、あとの仲間にも分かるようにします。', '変更は80行まで。'],
    'armor-scope': ['領分の盾', '一度に触れるファイルの数を抑えます。', '1ターンに6ファイルまで。'],
    'acc-test-first': ['赤緑のお守り', '直す前に、失敗するテストを書くよう思い出させます。', '指示に追加：先に失敗するテストを書く。'],
    'acc-small-diff': ['集中の指輪', '頼まれたことだけを変えるよう思い出させます。', '指示に追加：条件を満たす最小の変更にする。'],
    'acc-types': ['形の印章', '今ある型に合わせるよう思い出させます。', '指示に追加：今ある型を使い、無いAPIを作らない。'],
  };
  var GEAR_ID = { 'Typecheck Blade': 'weapon-typecheck', 'Trial Edge': 'weapon-tests', 'Tight Mail': 'armor-tight', 'Scope Shield': 'armor-scope', 'Red-Green Charm': 'acc-test-first', 'Focus Ring': 'acc-small-diff', 'Sigil of Shapes': 'acc-types' };
  var GEAR_NAMES = new RegExp(Object.keys(GEAR_ID).join('|'), 'g');
  // [label, in plain words, in working terms]
  var TRAITS = {
    'weak-tests': ['弱点：テスト', 'テストに弱い敵です。テストは、仕事が正しく動くかを確かめる小さな検査です。もう{tests}個あるので、変えるたびに確かめられます。', 'テストファイル{tests}個。クレリックか、テストを使う武器が有効。'],
    'armor-coupling': ['守り：つながりが多い', 'この部分は、ほかの{callers}か所から使われています。慎重に変えないと、思わぬ所に影響します。', '呼び出し元{callers}か所。先に要のファイルをガードで固定。'],
    'status-flaky': ['難点：気まぐれなテスト', 'コードが正しくても、たまに失敗するテストがあるようです。一度の失敗で決めつけず、もう一度確かめましょう。', '不安定の兆し{signals}件。ターンを使う前に先読みを。'],
    'immune-diff': ['無効：大きな変更', '一度に大きく変えると、確かめるのが難しくなります。小さく分けて進めましょう。', '対象は約{loc}行。変更量を抑える防具が有効。'],
    'armor-types': ['守り：型に厳しい', 'ここでは、値の種類（型）がきちんと決められています。あてずっぽうの名前は、はね返されます。', '型の宣言{types}個。先にメイジが型を決めるとよい。'],
  };
  var lang = function () { return (window.G && G.lang) ? G.lang() : 'en'; };
  var plainly = function () { var k = window.G && G.state && G.state.knowledge; return k === 'beginner' || k === 'apprentice'; };
  var fill = function (text, vars) { return text.replace(/\{(\w+)\}/g, function (m, k) { return vars && vars[k] !== undefined ? vars[k] : ''; }); };
  var rules = SAYS.map(function (pair) {
    var names = [];
    var re = pair[0].replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w)\}/g, function (m, k, at) { names.push(k); return at === 0 ? '([^.!?。！？\\n]+?)' : '(.+?)'; });
    return { re: new RegExp((/^\{/.test(pair[0]) ? '(?:^|(?<=[.!?。！？:：\\n]\\s?))\\s*' : '') + re + (/[.!?]$/.test(pair[0]) ? '\\s*' : '$'), 'g'), names: names, ja: pair[1] };
  });
  /** What the server said, with every sentence we know in Japanese. */
  window.ENGINE_SAYS = SAYS;
  window.engineJa = function (text) {
    return rules.reduce(function (out, r) {
      return out.replace(r.re, function () { var got = arguments, vars = {}; r.names.forEach(function (k, i) { vars[k] = got[i + 1]; }); return fill(r.ja, vars); });
    }, String(text)).replace(GEAR_NAMES, function (name) { return GEAR[GEAR_ID[name]][0]; }).replace(/^Run: /, '実行：').replace(/^Install it: /, '入れ方：');
  };
  /** A monster's trait: { label, text }. */
  window.traitWords = function (a) {
    var ja = lang() === 'ja' && TRAITS[a.id];
    return ja ? { label: ja[0], text: fill(ja[plainly() ? 1 : 2], a.vars) } : { label: a.label, text: a.text || '' };
  };
  /** A piece of gear: { name, text }. A relic keeps its quest's name. */
  window.gearWords = function (item) {
    if (!item) return { name: '—', text: '' };
    if (lang() !== 'ja') return { name: item.name, text: item.text || item.plain || '' };
    var ja = GEAR[item.id];
    if (ja) return { name: ja[0], text: ja[plainly() ? 1 : 2] };
    if (item.relic) { var q = item.name.replace(/ Relic$/, ''); return { name: '「' + q + '」の遺物', text: '「' + q + '」に勝ったときの、実証済みの手順です。' }; }
    return { name: item.name, text: item.text || item.plain || '' };
  };
})();

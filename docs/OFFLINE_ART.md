# Moonwatch offline art pack / オフライン用の絵パック

**Local review build.** The packaged browser game and Windows app work offline with classic artwork. This optional file adds detailed rooms, heroes and monsters. Running `node src/cli.ts play --demo` from the source checkout already uses those pictures.

## Choose the artwork

1. Open **Settings → Art pack → Choose file**. Pick the matching `.fcrpg-art` file on your device. Art Forge uses a different format, `.fcrpg-art.json`.
2. Choose **Yes, install** to save a copy (8.36 MB). You can still say no after choosing the file.
3. Restart the game. Quit and reopen the Windows app, or stop and restart the `fcrpg play` command. Refreshing the browser alone keeps the current artwork.
4. To return to classic artwork, open **Settings → Art pack**, choose **Yes, remove** and restart. Keep your original file if you want to add it again.

The game never downloads a pack. Projects using the same game configuration folder (`FCRPG_CONFIG`) share the installed copy. A missing or damaged pack leaves classic artwork available.

## 絵を切り替える

今回のテスト版では、パッケージ版と Windows アプリは標準の絵のままでもオフラインで遊べます。絵パックを追加すると、部屋や仲間、敵の絵がより細かくなります。ソースから起動する場合は、最初から追加の絵が入っています。

1. 「設定 → 絵パック → ファイルを選ぶ」で、このバージョン用の `.fcrpg-art` ファイルを開きます。アート工房で使う `.fcrpg-art.json` とは別のファイルです。
2. 「はい、追加する」を選ぶと、端末にコピーを保存します（8.36 MB）。ファイルを選んだ後でも取り消せます。
3. Windows アプリを終了して開き直します。ブラウザーで遊んでいる場合は、`fcrpg play` をいったん止めて、もう一度起動します。ページの再読み込みだけでは絵は変わりません。
4. 標準の絵に戻すには「設定 → 絵パック」で「はい、削除する」を選び、ゲームを再起動します。もう一度使いたいときのために、元のファイルは取っておいてください。

ゲームが絵パックをダウンロードすることはありません。同じ設定フォルダー（`FCRPG_CONFIG`）を使うプロジェクトでは、絵パックも共通です。ファイルがない場合や壊れている場合は、標準の絵で遊べます。

## Build a local copy / 手元で作る

From a reviewed source checkout with Node.js 22.18 or newer, choose a **new** filename outside the project. The command refuses to overwrite a file.

確認済みのソースのルートで Node.js 22.18 以上を使い、プロジェクトの外に新しいファイルを作ります。すでにあるファイルは上書きできません。

```sh
npm run art:pack -- ../Moonwatch.fcrpg-art
```

| Check / 確認項目 | Expected / 照合する値 |
| --- | --- |
| WebP images / 画像数 | 20 |
| Bytes / バイト数 | 8,355,366 |
| SHA-256 | `757e6d8162d86be9f705473277fcb01c6177ad35c0ddd02c93c3c3c423e45b95` |

To check a copy, compare the output below with the SHA-256 above. ファイルの確認には、次のコマンドで表示される値を上の SHA-256 と見比べます。

- PowerShell — `Get-FileHash -Algorithm SHA256 ../Moonwatch.fcrpg-art`
- Linux — `sha256sum ../Moonwatch.fcrpg-art`

The [builder](../scripts/pack-offline-art.ts) joins the original WebP files from [src/web/art](../src/web/art/) in the order fixed in [src/art-pack.ts](../src/art-pack.ts). There is no header or archive to extract. The game checks both the byte count and SHA-256 before using the pack. The build leaves Git sources intact and stages compact browser files in `dist/web`. It adds no runtime dependencies.

The [art guide](ART_GUIDE.md#moonwatch-room-paintings) records nine backgrounds and five character sheets. [Monsters and specialists](ART_GUIDE.md#animated-monsters-and-specialists) account for six more sheets. These images were generated from descriptions for this game with ChatGPT’s image generator and encoded locally. Record origin, credits and redistribution approval on the [task card](TASK_CARD.md) before sharing a new edition.

## Review both modes / 両方の表示を確認する

Use the [contributor checks](../AGENTS.md), temporary game and CLI profiles and practice heroes. Keep the same temporary `FCRPG_CONFIG` across restarts. Run `npm pack`, install the local tarball in a clean temporary folder and start its local `fcrpg play --demo`. Repeat in the Windows app. Source play alone cannot demonstrate installation.

確認には一時フォルダーと練習用の仲間を使います。再起動後も同じ一時設定（`FCRPG_CONFIG`）を使ってください。ソースから起動すると追加の絵が入っているため、絵パックの追加と削除はパッケージ版と Windows アプリで試します。

| Try / 操作 | Expect / 期待する結果 |
| --- | --- |
| Start offline with an empty profile / 初回起動 | The Tavern and monster guide work with classic art. 酒場と魔物図鑑を標準の絵で見られます。 |
| Pick the pack, then decline / 選んでから取り消す | Nothing is installed. 絵は追加されません。 |
| Try a short copy and a same-size copy with one changed byte / 短いファイルと同じ長さで1バイト変えたファイルを試す | Both fail. どちらも使えません。 |
| Confirm installation and restart / 追加して再起動 | Compare the Tavern and monsters with the source game. 酒場と敵の絵をソース版と見比べます。 |
| Decline removal, then confirm it and restart / 削除を一度取り消してから削除し、再起動 | Only the confirmed removal restores classic art. 削除を確定した後だけ標準の絵に戻ります。 |

Record both package sizes and the optional file size separately. Run the unchanged speed comparison against the agreed base and report any regression or skipped check. Keep normal review and release approvals in place.

### Check the installed copy / インストール済みのゲームを確認する

After installing the reviewed local tarball under a clean prefix such as `../installation`, run this from the matching source checkout. It uses a temporary profile, compares every packed script, style, font and painting, and exercises a damaged pack, repair, removal and restart. This check imports code from the selected installation. Use a trusted copy only.

確認済みのローカルパッケージを空のフォルダー（例 `../installation`）にインストールし、同じ版のソースのルートで次を実行します。一時設定でゲームのファイルと絵を照合し、破損時の動作、入れ直し、削除と再起動を確認します。指定したゲームのコードが実行されるので、信頼できるコピーだけを使ってください。

```sh
node scripts/check-offline-art.ts ../installation ../Moonwatch.fcrpg-art
```

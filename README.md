# 墨しりとり

英単語のしりとり。前の語の終わりに次の語の頭を重ね、重ねた文字が多いほど点が高く、墨流しの輪も大きく広がります。

https://s70rm3892.github.io/Sumitori/

## 遊び

- **しりとり** — 手札からつながる語を選び、意味を 4 択で当てると置ける。自分でつづりを書くと点は 2 倍。相手は CPU（3 段階、1〜3 人）、一人書き（3 回まちがえるまで）、友達（部屋の番号で 2〜6 人。空いた席に CPU も足せる）。
- **真贋** — 同じ語を使った文の中から、意味の食い違う 1 文を見抜く。
- **根組み** — 接頭辞・語根・接尾辞の札から語を組む。

まちがえた語は「にじみ帳」に残り、続けて 2 回正解すると消えます。

重いときは、入口の下の「墨 動く」を押すと模様が止まります（輪が増えたときだけ描きます）。

## アカウント

[単語道場](https://github.com/S70RM3892/Kioxia)と同じ名前と合言葉でログインできます。道場の記録は**読むだけ**で、復習の期日が来た語を手札に出やすくするために使います。ログインしなくても全部遊べます。

この作品の最高点と「にじみ帳」は、ログインしていれば `sm_saves` の自分の行に保存され、端末の間で共有されます（表の定義は `supabase/`）。ログインしていなければ、その端末にだけ残ります。

## 開発

```sh
npm install
npm run dev
npm test
npm run build
npm run deploy   # dist/ を gh-pages ブランチに置く
```

- `src/engine/` — 規則と出題。画面に依存せず、乱数の種が同じなら同じ結果になる。
- `src/ink/` — 墨流しの模様（WebGL2）と音。
- `src/online/` — ログイン、記録、友達の部屋（`room.ts`。Supabase Realtime の放送だけを使い、部屋主の端末が正しい盤を持って全員に配る）。
- `src/ui/` — 画面。

### 単語データ

`src/data/` と `public/data/` は、単語道場の `builtin.json` と語源のテキストから作ったものです。道場の単語が増えたら作り直します。

- 道場に無い基本語（dog、water、grind など）は `data/basic.txt` に訳を書いて足しています。
- 自分で書くときは、英和辞書 [EJDict-hand](https://github.com/kujirahand/EJDict)（CC0）にある語も使えます。

```sh
npm run data -- <builtin.json> <語源の txt があるフォルダ> <EJDict の src フォルダ>
```

## 使っているもの

書体: Shippori Mincho B1、IM Fell Double Pica（どちらも SIL Open Font License）。

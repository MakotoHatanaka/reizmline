# Re:izm メンバー管理ツール

応募フォームの回答から正式メンバーを選び、ナンバーごとにLINEグループへの招待状況をチェックするツール。
チェック状況は Netlify Blobs に保存され、合言葉を知っている運営メンバー全員で共有できる。

## 構成

- `public/index.html` … 画面
- `netlify/functions/api.mjs` … 保存用API（合言葉チェック＋Netlify Blobsへの読み書き）
- `netlify/functions/sheet.mjs` … スプレッドシートを読み込んで一覧に変換
- `netlify/functions/members.mjs` … スプレッドシートに接続できなかったとき用の予備データ
- `netlify.toml` / `package.json` … Netlifyの設定

## デプロイ手順

※ 画面だけをドラッグ&ドロップする「Netlify Drop」ではAPIが動かないので、下のどちらかで。

### A. GitHub経由（おすすめ）
1. このフォルダの中身をGitHubの新しいリポジトリ（Private推奨）にアップロード
2. Netlify → Add new project → Import an existing project → GitHub → そのリポジトリを選択
3. ビルド設定はそのまま（netlify.toml が読まれる）で Deploy

### B. Netlify CLI
```bash
npm install
npx netlify-cli login
npx netlify-cli deploy --prod
```

### 合言葉をかけたいとき（任意）
Netlify → Project configuration → Environment variables → Add a variable
- Key: `PASSCODE`
- Value: 運営で共有する合言葉（例：好きな文字列）

設定しなければ誰でも開ける。設定後に **再デプロイ**（Deploys → Trigger deploy）すると有効になる。

## 回答データについて
スプレッドシート（リンクを知っている全員が閲覧可）を直接読み込むので、回答の追加・削除は自動で反映される（約30秒〜1分）。
スプレッドシートの共有を「制限付き」に変えると読めなくなり、最後に読めたデータが表示される。
選択・招待のチェックは各回答に固定のIDで紐づいているので、回答が増減しても既存のチェックはずれない。

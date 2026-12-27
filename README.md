# シフト・リバーシ（Shift Reversi）

盤面が特定のタイミングでスライド・回転・傾斜する、新感覚の8×8オセロゲームです。  
外部ライブラリのビルドが不要な静的 Web アプリ（HTML / CSS / ES Modules）なので、Vercel や GitHub Pages でそのまま公開できます。

## 主な機能

- **5つのゲームモード**
  - ハイブリッド（トリガーマス＋4ターンごとの予兆シフト）
  - トリガー戦略（ランダム要素なしの読み合い勝負）
  - 重力ティルト（3枚以上反転 or 3ターンごとに全石が滑る）
  - カオス予兆（2ターンごとに多彩な全体ギミックが発生）
  - クラシック（通常の8×8オセロ）
- **多彩な盤面ギミック**：行・列ループスライド、中央4×4／全体90°回転、外周リング回転、重力ティルト、移動後の連鎖反転（ON/OFF切替可）
- **対戦相手**：CPU（標準・移動後評価付き）／ CPU（やさしい）／ 2人ローカル対戦
- **快適なUI**：ホバー時の移動範囲・反転予告ハイライト、次回予告カウントダウン、Undo、シフト履歴ログ、ルール説明モーダル、Web Audio効果音

## ローカル実行・テスト

```bash
# テスト（Node.js 22+）
npm test

# 自己完結HTMLの生成
npm run build:artifact

# ローカルサーバー起動
python3 -m http.server 8000
```

## Vercel での公開方法

1. [Vercel](https://vercel.com) に GitHub アカウントでログイン
2. **Add New… → Project** から `pekolala/shift-reversi` を **Import**
3. 設定はそのまま（Framework Preset: `Other`、Build Command: 空欄）で **Deploy**

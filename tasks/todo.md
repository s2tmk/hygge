# Hygge PoC

## Goal / context / constraints / done criteria

- Goal: `App/Hygge.md` と `App/Hygge 実装設計.md` に沿い、登録から後日利用までをローカルで完結できるPWAを実装する。
- Context: 新規の空ディレクトリ。React + Vite + Hono + TypeScriptを単一アプリとして構成する。
- Constraints: 初回版はGoogle認証をテストセッションへ置換し、Google Mapsは明示的なプレースホルダーとする。カラーハンティングは8色+白黒の10色を採用する。本番Cloudflare resourceは作成しない。
- Done: typecheck、lint、unit、integration、C2相当E2E、buildが成功し、仮想ユーザーが登録、予約、当日、後日アルバム、通報、通知、運営、抹消を利用できる。

## Planner

- [x] 要件・実装設計・既知の初回版例外を確認する。
- [x] 実装スライスとC2相当の受入シナリオを定義する。
- [x] 基盤、データモデル、時刻シミュレーションを構築する。
- [x] 登録、日程、予約、参加グループ編成、通知を実装する。
- [x] 当日イベント、掲示板、遊び方を実装する。
- [x] 後日アルバム、通報、運営、登録抹消を実装する。

## Generator evidence

- [x] 依存関係を固定し、READMEの再現手順を用意する。
- [x] Unit / integration / E2Eの各層へ受入条件を割り当てる。
- [x] 全検証コマンドの結果を記録する（typecheck/lint、unit 20件・分岐100%、integration 6件、E2E 8件、production build）。

## Evaluator

- [x] 主要分岐のtrue/falseをE2Eで確認する。
- [x] 越権アクセス、上限、期限、冪等性、過去非表示を確認する。
- [x] 最終差分と不要な仕様逸脱を確認する。
- [x] lockfileだけを使う `npm ci` とproduction buildでクリーン再現性を確認する（Dockerfile/composeも作成済み。Docker Hubのcredential取得timeoutによりimage pullのみ未確認）。

## 表現レギュレーション更新

- [x] 画面・README・テストから恋愛サービスを想起させる語彙を除去する。
- [x] 「参加グループ編成」「参加成立」「参加可否」へ表現を統一する。
- [x] 禁止語彙の再混入を自動テストで検知する。

## Apple design refresh

- [x] 指定された `apple-design` スキルと現行UIを監査する。
- [x] グローバルCSSの色、タイポグラフィ、階層、マテリアル、操作フィードバックを再設計する。
- [x] ナビゲーションアイコンとブランドマークを共通トーンへ統一する。
- [x] reduced motion / transparency / contrastとレスポンシブ表示を確認する。
- [x] typecheck、lint、unit、integration、C2 E2E、buildを再実行する。
- [x] 主要画面をデスクトップ・モバイルで視覚評価し、必要な調整を反映する。

## Navigation and card corrections

- [x] 仮予約キャンセルを日程画面から予約画面へ移す。
- [x] 日程カードの日付を左側の月・日の1箇所だけに整理する。
- [x] アプリ内のブランドマークを撤去し、PWA用アセットとしてのみ残す。
- [x] E2Eを新しい操作経路へ更新する。
- [x] typecheck、lint、unit、integration、C2 E2E、buildと実表示を再確認する。

## Manual lifecycle walkthrough

- [x] test環境のseed、仮想時計、session切替方法を確認する。
- [x] 仮予約、締切後、当日、終了後、保存期限後の操作手順をREADMEへ記載する。
- [x] コマンドとMarkdown構造を検証する。

## Check-in photo preprocessing

- [x] 400応答の入力検証と設計書の画像要件を突合する。
- [x] 目印写真とアルバム写真をCanvasで縮小・再エンコードしてから送信する。
- [x] 実際にデコードできる画像fixtureでE2Eを更新する。
- [x] READMEの画像条件を更新する。
- [x] typecheck、lint、unit、integration、C2 E2E、buildとブラウザ実表示を再確認する。

## Destructive action confirmations

- [x] 仮予約キャンセルと欠席連絡の既存操作・モーダルパターンを確認する。
- [x] 仮予約キャンセルの確定前に確認モーダルを表示する。
- [x] 欠席連絡の確定前に確認モーダルを表示する。
- [x] 「戻る」では状態を変更せず、確定時だけAPIを呼ぶことをE2Eで確認する。
- [x] typecheck、lint、unit 24件、integration 6件、C2 E2E 8件、buildを再実行する。

## Lightroom color mixer palette

- [x] Adobe公式のカラーミキサー8色と現行の色定義・参照箇所を確認する。
- [x] 白黒以外をレッド、オレンジ、イエロー、グリーン、アクア、ブルー、パープル、マゼンタへ変更する。
- [x] データ定義とグローバルCSSを素直なsRGBカラーコードで統一する。
- [x] 既存の紺・桃の割当をアクア・マゼンタへ移行する。
- [x] 要件書・実装設計とパレット固定テストを更新する。
- [x] typecheck、lint、unit 25件、integration 6件、C2 E2E 8件、buildを再実行する。

## Album photo download response

- [x] HTMLが保存される条件をCloudflareのasset routingと実ダウンロードで再現する。
- [x] `/api/*` をSPA asset fallbackより先にWorkerへルーティングする。
- [x] E2Eでダウンロードしたファイル名・画像bytesを、integrationでMIME typeとattachment headerを検証する。
- [x] typecheck、lint、unit、integration、E2E、buildと最終差分を確認する。

## Photo selection preview

### Planner

- [x] チェックインとアルバムの既存アップロード導線、画像前処理、E2Eを確認する。
- [x] 主ボタンから写真選択を開き、選択後はファイル名ではなくプレビューと確定操作を表示する受入条件を定義する。

### Generator

- [x] 共通の写真選択・プレビューUIを実装し、チェックインとアルバムへ適用する。
- [x] 操作手順とE2Eを新しい導線へ更新する。

### Evaluator

- [x] 選択前、プレビュー、選び直し、送信後、10枚上限の各状態を確認する。
- [x] typecheck、lint、unit 25件、integration 6件、E2E 8件、buildとデスクトップ／モバイル実表示を確認する。

## Fixed Kuga-yama photo walk map

### Planner

- [x] 既存の固定開催地、コースplaceholder、当日画面、C2 E2Eを確認する。
- [x] PoCの全日程を杉並区の同一コースへ統一し、共有済みGoogle My Mapsを埋め込む受入条件を定義する。

### Generator

- [x] コース・集合場所の固定設定とAPIレスポンスを実データへ置き換える。
- [x] レスポンシブなGoogle My Maps埋め込みと外部表示リンクを当日画面へ実装する。
- [x] READMEと自動テストを固定コース仕様へ更新する。

### Evaluator

- [x] typecheck、lint、unit 26件・coverage 100%、integration 7件、C2 E2E 8件、buildを実行する。
- [x] デスクトップ／モバイルで埋め込み表示とレイアウトを確認し、最終差分を監査する。

## Minimal fixed-course photo walk

### Planner

- [x] 遊び方選択UI、活動選択API、色割当、関連型・DB・テスト・文書の参照箇所を特定する。
- [x] Googleマップと固定コースを常時表示し、選択操作を一切残さない受入条件を定義する。

### Generator

- [x] 当日画面を固定コースの常時表示へ簡素化し、活動選択UIと状態管理を削除する。
- [x] 活動選択API、色割当ドメイン、関連型・設定・DB列／テーブルを削除する。
- [x] seed、テスト、READMEを固定コースだけの仕様へ更新する。

### Evaluator

- [x] 不要な文言・識別子・スタイルの残存がないことを検索で確認する。
- [x] migration、typecheck、lint、unit、integration、E2E、buildを実行する。
- [x] 最終差分を監査し、固定コース以外の当日機能へ回帰がないことを確認する。

## Check-in action layout

### Planner

- [x] 到着・連絡カードのDOM構造、既存ブレークポイント、関連E2Eを確認する。
- [x] PCは3ボタンを等幅1行、スマートフォンはチェックインを全幅・遅刻と欠席を等幅2列にする受入条件を定義する。

### Generator

- [x] 3操作を共通のレスポンシブグリッドへまとめ、写真選択後のプレビュー表示を維持する。
- [x] PC／スマートフォンの行位置と幅比率をE2Eで固定する。
- [x] PC実測で見つかった共通ボタン最小幅の競合を、チェックイン固有の上書きで解消する。

### Evaluator

- [x] typecheck、lint、関連E2E、buildを実行する。
- [x] 最終差分と実表示を確認し、到着・連絡以外の写真アップロードUIへ回帰がないことを確認する。

## Editable profile settings

### Planner

- [x] 初回登録フォーム、設定画面、プロフィールAPI／DB、ユーザーDTO、関連テストを確認する。
- [x] 全登録項目を現在値入りで編集でき、保存直後と再読込後に反映される受入条件を定義する。

### Generator

- [x] 初回登録と設定で共有するプロフィールフォームを実装する。
- [x] 設定画面からプロフィールを更新し、ユーザーキャッシュと表示名へ反映する。
- [x] 更新時に初回登録完了日時を保持し、API／E2Eの回帰テストを追加する。
- [x] 選択カードのE2E操作を、利用者と同じ表示ラベルのクリックへ合わせる。

### Evaluator

- [x] typecheck、lint、unit、integration、E2E、buildを実行する。
- [x] 最終差分とPC／スマートフォンの実表示を確認する。

## Read-only birth decade

- [x] 設定画面では生まれた年代を表示のみとし、初回登録フォームの選択は維持する。
- [x] 登録済みプロフィールの更新APIで生まれた年代を保持する。
- [x] integration、関連E2E、typecheck、lint、buildで再検証する。

## Next session: copy polish and Cloudflare deployment

- [ ] 各画面の文言を通覧し、トーン・用語・分かりやすさをブラッシュアップする。
- [ ] 関連テストを更新し、typecheck、lint、test、buildを実行する。
- [ ] 検証完了後にCloudflareへデプロイし、本番環境をスモークテストする。

## Issue #1: Change App Name

### Plan

- [x] 大文字・小文字を保持し、全ての旧ブランド表記を `hygge` / `Hygge` / `HYGGE` へ統一する。
- [x] 名前を含むファイル名、設定、永続識別子、テスト期待値を同じ規則で更新する。
- [x] 旧名称の残存と新名称の主要表示・設定を自動検証する。
- [x] typecheck、lint、unit、integration、E2E、build、`git diff --check` を実行する。
- [x] 独立評価とルート監査で全受け入れ条件を確認する。

### Review

- Generator cycle 1（Plan v1）: ローカルの名前スキャン、typecheck、lint、unit、integration、E2E、production build、差分監査を実施。独立評価は PASS（`independent_evaluation: true`）、AC-1〜AC-5 は SATISFIED、root staged-diff audit は passed、外部副作用はなし。

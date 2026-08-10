# Koselig PoC

`App/Koselig.md` と `App/Koselig 実装設計.md` に基づく、フォトウォーク参加者向けPWAの初回実装です。React SPAとHono APIを1つのCloudflare Workerとして動かし、ローカルD1/R2、Cron相当job、PWA assetsを利用します。

## 初回版の範囲

- Googleログインボタンは、ローカルのデモsessionを発行してonboardingへ進みます。本番環境ではデモログインとテストhelperを404にしています。
- 開催地は東京都杉並区、集合場所は蜃気楼珈琲に固定し、「久我山〜井の頭公園 フォトウォーク」のGoogle My Mapsを埋め込み表示します。
- 当日の案内では固定コースと経由地を常時表示し、参加者はGoogleマップに沿って歩きます。
- アプリ内通知boxは完全に利用できます。Service WorkerのPush受信・通知clickと購読保存を実装していますが、VAPID鍵未設定の初回ローカル版では無効で、設定画面に理由を表示します。
- 本番Cloudflare resource、Google OAuth、VAPID secretは作成・登録していません。Cloudflare resourceがplaceholder IDのまま `npm run deploy` を実行しないでください。

## ローカル起動

必要環境はNode.js 24（`.node-version`）です。

```bash
npm ci
npm run db:migrate:local
npm run dev
```

`http://localhost:5173` を開き、「Googleでログイン」を押すとプロフィール登録へ進みます。ローカルD1/R2は `.wrangler/` に保存され、本番resourceへ接続しません。

## 仮予約から後日までを手動確認する

通常のローカル環境では実時間を待つ必要があるため、通し確認には仮想時計と仮想ユーザーを利用できる `APP_ENV=test` を使います。以下の `reset` はtest専用D1/R2だけを初期化し、`APP_ENV=local` のデータには影響しません。

### 1. test環境を起動する

ターミナルAで次を実行します。

```bash
npm ci
npm run db:migrate:test
npm run dev:test
```

通常は `http://127.0.0.1:5173` で起動します。5173番が使用中の場合は、最後のコマンドだけ次へ置き換えます。

```bash
npm run dev:test -- --port 5175
```

以降の `KOSELIG_BASE_URL` は、実際に表示されたURLへ合わせてください。

### 2. データを初期状態へ戻してseedする

別のターミナルBで実行します。何度でも同じ状態からやり直せます。

```bash
export KOSELIG_BASE_URL=http://127.0.0.1:5173
curl -fsS -X POST "$KOSELIG_BASE_URL/api/test/reset"
curl -fsS -X POST "$KOSELIG_BASE_URL/api/test/seed"
```

seed直後の仮想時刻は `2030-06-04 12:00 JST` です。ブラウザで `$KOSELIG_BASE_URL` を開き、開発者ツールのConsoleへ次を貼り付けると、中心personaの「ひより」でログインして予約画面へ移動します。

```js
fetch('/api/test/session', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userId: 'user-hiyori' }),
}).then(() => location.assign('/reservations'))
```

このsession切替はtest環境だけで利用できます。別personaを確認するときは `userId` を自動検証の仮想ユーザー表にあるIDへ変更します。

### 3. 仮予約とキャンセルを確認する

1. 「予約」画面で、東京都 杉並区のカードが「仮予約」になっていることを確認します。
2. 「仮予約をキャンセル」を押し、カードが一覧から消えることを確認します。
3. 「日程」画面へ移動し、東京都 杉並区のカードで「仮予約する」を押します。
4. 日程カードには「仮予約」状態だけが表示され、キャンセル操作がないことを確認します。
5. 「予約」画面へ戻り、仮予約カードとキャンセル操作が表示されることを確認します。ここではキャンセルせず、次へ進みます。

### 4. 締切後の参加可否を確認する

仮想時刻を締切後の `2030-06-04 17:00 JST` へ進め、定期jobを実行します。

```bash
curl -fsS -X POST "$KOSELIG_BASE_URL/api/test/time" \
  -H 'Content-Type: application/json' \
  -d '{"now":1906790400000}'
curl -fsS -X POST "$KOSELIG_BASE_URL/api/test/jobs"
```

ブラウザを再読み込みし、次を確認します。

- 東京都 杉並区のカードが「予約成立」になり、「当日の案内を見る」が表示される。
- 当日の案内に、ひよりを含む4名が表示される。
- 「通知」に予約結果の通知が追加される。
- もう一度同じjobを実行しても結果が重複しない。

`user-outlier` へsessionを切り替えると、同じ日程が「予約不成立」になっていることも確認できます。確認後は `user-hiyori` へ戻してください。

### 5. 当日の機能を確認する

仮想時刻を開始時刻の `2030-06-05 15:00 JST` へ進めます。

```bash
curl -fsS -X POST "$KOSELIG_BASE_URL/api/test/time" \
  -H 'Content-Type: application/json' \
  -d '{"now":1906869600000}'
curl -fsS -X POST "$KOSELIG_BASE_URL/api/test/jobs"
```

「予約」→「当日の案内を見る」と進み、次を操作します。

1. 集合場所が蜃気楼珈琲であること、固定コースのGoogle My Mapsが埋め込まれていること、4名の参加者を確認します。
2. 「チェックイン」を押して手元のJPEG/PNG/WebP（元ファイル50MB以下）を選びます。ファイル名ではなく写真のプレビューが表示されます。
3. 内容を確認して「この写真でチェックイン」を押します。ブラウザが長辺1600px以下のJPEGへ縮小・再エンコードし、付随情報を除去してから送信します。送信ファイルは5MB以下になります。
4. ボタンが「写真を準備中…」へ変わった後、掲示板に目印写真と「到着しました」が表示されることを確認します。
5. 「遅刻を知らせる」を押し、定型連絡が追加されることを確認します。
6. 約8 km・徒歩約1時間53分の固定コースと経由地一覧を確認します。地図下の「Googleマップで開く」から別タブ表示も確認できます。
7. 必要に応じて参加者の「通報」を開き、理由を送信します。内容は他の参加者には表示されません。

「欠席を知らせる」は参加人数を変える分岐なので、メインの通し確認では押さないでください。確認する場合は最後に実行し、手順2のreset/seedからやり直します。

### 6. 終了後のアルバムを確認する

仮想時刻を終了後の `2030-06-05 18:00 JST` へ進め、終了処理を実行します。

```bash
curl -fsS -X POST "$KOSELIG_BASE_URL/api/test/time" \
  -H 'Content-Type: application/json' \
  -d '{"now":1906880400000}'
curl -fsS -X POST "$KOSELIG_BASE_URL/api/test/jobs"
```

ブラウザを再読み込みして「アルバム」へ移動し、東京都 杉並区のアルバムで次を確認します。

1. 「写真を追加」を押してJPEG/PNG/WebP（元ファイル50MB以下）を選び、ファイル名ではなくプレビューが表示されることを確認します。「この写真を追加」で送信すると、ブラウザで長辺2400px以下へ自動調整され、自分の枚数が増えます。一人10枚が上限です。
2. 写真を開き、拡大、ダウンロード、本人削除を確認します。
3. 写真の通報画面を開き、理由を送信できることを確認します。
4. 「通知」に終了後の案内が追加されていることを確認します。

### 7. 28日後の自動削除を確認する

仮想時刻を保存期限より後の `2030-07-04 12:00 JST` へ進めます。

```bash
curl -fsS -X POST "$KOSELIG_BASE_URL/api/test/time" \
  -H 'Content-Type: application/json' \
  -d '{"now":1909364400000}'
curl -fsS -X POST "$KOSELIG_BASE_URL/api/test/jobs"
```

「アルバム」を再読み込みし、対象アルバムと保存写真が一覧から消えていることを確認します。確認後に初期状態へ戻す場合は、手順2のresetとseedを再実行してください。

### 追加で運営機能を確認する

参加者または写真を通報した後、Consoleのsession切替コードで `user-admin` を指定し、`/settings` を開きます。通報内容の確認、利用者への通知、写真/ユーザー削除、対応済みへの変更を確認できます。終わったら `user-hiyori` へ戻すか、reset/seedを実行してください。

## 自動検証

```bash
npm run typecheck
npm run lint
npm run test:coverage
npm run test:integration
npm run test:e2e
npm run build
```

E2Eは `APP_ENV=test` のtest専用D1/R2を使い、仮想時計と次の仮想ユーザーをseedします。

| ID | 表示名 | 用途 |
| --- | --- | --- |
| `user-new` | 未登録 | 初回ログイン・onboarding |
| `user-hiyori` | ひより | 主参加者。予約から後日までの中心persona |
| `user-aoi` / `user-ren` / `user-kai` / `user-yui` | あおい / れん / かい / ゆい | 成立条件・当日グループ |
| `user-outlier` | すみれ | 非隣接年代・越権拒否 |
| `user-admin` | Koselig運営 | 通報・通知・中止・削除 |

C2の条件対応は [`tests/e2e/C2_COVERAGE.md`](tests/e2e/C2_COVERAGE.md) に記載しています。Playwrightはホストにインストール済みのGoogle Chromeを使用します。

## Dockerでのクリーン検証

依存をホストへ入れずにbuildやunit testを再現できます。

```bash
docker build --target verify -t koselig-verify .
docker run --rm koselig-verify npm run typecheck
docker run --rm koselig-verify npm run lint
docker run --rm koselig-verify npm test
docker run --rm koselig-verify npm run build
```

固定スナップショットをDockerでローカル起動する場合は次を使います。

```bash
docker compose up --build
```

## 構成

- `src/client`: React Router画面、React Query、グローバルCSS、PWA登録
- `src/server`: Hono API、D1 repository helper、R2 media、scheduled job
- `src/server/domain`: 参加グループ編成とJST日程の純粋関数
- `migrations`: D1 schema、制約、5名上限trigger
- `tests/unit`: 業務ルールと入力schema
- `tests/integration`: Cloudflare workerd + local D1/R2
- `tests/e2e`: 登録、予約、当日、後日、運営、抹消のC2シナリオ

## 実装済みフロー

- プロフィール制約、4週間の日程、水・日、前日15:00締切、5名上限
- 最大人数の参加グループ編成、年代・同性条件、予約順tie-break、冪等job
- 予約3状態、締切前キャンセル、欠席3名未満中止
- 未読/既読通知box、終了通知、運営通知
- 目印写真チェックイン、定型掲示板、終了後非表示/削除
- 久我山〜井の頭公園の固定コースとGoogle My Maps埋め込み、経由地一覧、17:30画面案内
- 非公開R2写真、10枚上限、拡大、download、本人/運営削除、28日削除
- 参加者/写真の非公開通報、運営対応、監査記録
- 登録抹消、仮予約削除、成立済み欠席扱い、session失効
- PWA manifest、precache、Push受信/通知click、API/mediaをキャッシュしない設定

## 表現レギュレーション

- Koseligは恋愛・交際を目的とするサービスとして表現しない。
- 参加者の組み合わせには「参加グループ編成」、結果には「参加成立」「予約成立」「参加可否」を使う。
- 恋愛・交際サービスを直接想起させる語彙は、画面、通知、エラー、ヘルプ、テスト名を含む利用者接点で使用しない。
- `tests/unit/content-regulation.test.ts` が対象ファイルを走査し、禁止語彙の再混入を検知する。

## 本番化前の残作業

初回版で明示的に外したGoogle OAuthに加え、Cloudflare D1/R2 resource ID、VAPID鍵とOS Push配信、実ドメイン、privacy policyを設定し、Google My Mapsの共有状態を含むクラウド受入確認を行います。認証なしの現在版を公開運用しないでください。

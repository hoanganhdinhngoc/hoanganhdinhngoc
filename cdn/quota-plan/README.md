# NieR // Antigravity Pro Quota Plan

Dashboard theo dõi quota **Google Antigravity Pro** theo thời gian thực với giao diện NieR, tự động tính kế hoạch tiêu thụ hàng ngày/tuần để **không cạn quota giữa chừng** và **không để thừa > 5% khi reset tuần**.

- **Dashboard:** `https://hoanganhdinhngoc.io.vn/cdn/quota-plan/`
- **API Cloudflare KV:** `https://hoanganhdinhngoc.io.vn/api/quota`

---

## Cài Collector chạy 24/7 trên VPS Linux (kể cả khi tắt PC)

### Bước 1: Cài `agy` CLI & đăng nhập 1 lần qua SSH
```bash
curl -fsSL https://antigravity.google/cli/install.sh | bash
export PATH="$HOME/.local/bin:$PATH"
agy login --no-browser
```
(Mở link hiện ra trên trình duyệt, đăng nhập tài khoản Google AI Pro, rồi dán mã code lại vào terminal.)

### Bước 2: Tạo file cấu hình `~/.quota-sync.env`
```bash
cat > ~/.quota-sync.env <<'EOF'
QUOTA_API_URL=https://hoanganhdinhngoc.io.vn/api/quota
QUOTA_SYNC_SECRET=<DAN_SECRET_CUA_ANH_VAO_DAY>
EOF
chmod 600 ~/.quota-sync.env
```

### Bước 3: Tải script & đặt cron mỗi 5 phút
```bash
curl -fsSL https://hoanganhdinhngoc.io.vn/cdn/quota-plan/collectors/sync-quota.sh -o ~/sync-quota.sh
chmod +x ~/sync-quota.sh
~/sync-quota.sh   # Chạy thử 1 lần để kiểm tra OK

(crontab -l 2>/dev/null; echo "*/5 * * * * $HOME/sync-quota.sh >> $HOME/quota-sync.log 2>&1") | crontab -
```

---

## Chạy trên Windows PC (tuỳ chọn)

```powershell
$env:QUOTA_SYNC_SECRET = "<DAN_SECRET_CUA_ANH_VAO_DAY>"
powershell -ExecutionPolicy Bypass -File .\collectors\sync-quota.ps1 -IntervalMinutes 5
```

---

## API Contract (`/api/quota`)

- `GET /api/quota?days=14` → Trả về `{ ok, serverTime, hasData, latest, history, settings }`.
- `POST /api/quota` (Header `Authorization: Bearer <QUOTA_SYNC_SECRET>`):
  - Nhận output JSON thô từ `agy usage --json` hoặc canonical JSON.
  - Nhận `{ "action": "update_settings", "settings": { ... } }` để đồng bộ cài đặt kế hoạch giữa PC và điện thoại.

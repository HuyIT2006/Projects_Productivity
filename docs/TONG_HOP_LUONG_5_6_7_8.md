# Tổng Hợp Phân Hệ Giám Sát & Phát Hiện Điểm Nghẽn (Luồng 5 – 6 – 7 – 8)

Tài liệu này tổng hợp toàn bộ **nhiệm vụ của từng luồng** và **những hạng mục đã hoàn thiện** (Workflow n8n, Backend API Next.js, Cơ sở dữ liệu PostgreSQL và Giao diện Web) cho phân hệ **Team Tracking & Bottleneck Detection** (`member-2`).

---

## 1. Bức tranh tổng thể & Mối liên kết 4 luồng

Bốn luồng **5 → 6 → 7 → 8** hoạt động như một vòng phản hồi khép kín theo thời gian thực và theo lịch định kỳ (Cron):

```text
[Luồng 5: Kanban & Realtime Status Tracker]
   │  Sinh dữ liệu tiến độ: tasks.status, updated_at, lead_time_hours, task_logs, activity_history
   ▼
[Luồng 6: Stuck Task Alert & Email Warning]
   │  Quét task kẹt > 24h → bật cờ is_bottleneck = true → gửi Email cho Người chậm & Trưởng nhóm
   ▼
[Luồng 7: AI Bottleneck Diagnostic (Gemini AI)]
   │  Chẩn đoán 4 nhóm điểm nghẽn theo từng dự án → phân cấp Severity → đề xuất giải pháp hành động
   ▼
[Luồng 8: Member Productivity Scoring (Gemini AI)]
   │  Chấm điểm năng suất (/200), xếp hạng (A+..F), xu hướng & nhận xét AI → cập nhật members.productivity_score
   └──────────────► Phản hồi ngược lại cho Luồng 7 & công tác điều phối nhân sự
```

---

## 2. Chi tiết từng luồng: Nhiệm vụ & Kết quả đã hoàn thiện

### 2.1. Luồng 5: Realtime Status Tracker (Theo dõi trạng thái thời gian thực)

#### Nhiệm vụ
- Ghi nhận mọi thao tác kéo thả hoặc chuyển đổi trạng thái công việc (`TODO` → `IN_PROGRESS` → `IN_REVIEW` → `DONE` / `BLOCKED`) theo thời gian thực.
- Tự động tính **Lead Time** (`lead_time_hours` – tổng số giờ từ lúc tạo task đến khi hoàn thành `DONE`), kiểm tra hoàn thành đúng hạn hay trễ hạn, và lưu vết lịch sử phục vụ kiểm toán cũng như làm dữ liệu gốc cho Luồng 6, 7, 8.

#### Những gì đã làm được
- **n8n Workflow (`n8n-workflows/member-2/flow-5-realtime-status-tracker.json`):**
  - Tiếp nhận sự kiện qua `Webhook - Receive Status Change` (`POST /webhook/flow5-status-tracker`).
  - Xác thực chặt chẽ đầu vào (`UUID`, trạng thái hợp lệ, chặn trùng `old_status == new_status`, kiểm tra tồn tại trong DB, trả mã `400` / `404` chuẩn).
  - Tính `lead_time_hours`, `efficiency_score`, phát hiện `BLOCKED` (`is_bottleneck`), cập nhật bảng `tasks` và ghi đồng thời vào `task_logs` + `activity_history`.
- **Backend API (`apps/web/app/api/`):**
  - `PUT /api/tasks/[id]/status` (`tasks/[id]/status/route.ts`): Cập nhật trạng thái trong PostgreSQL, tính `lead_time_hours`, ghi log và bắn bất đồng bộ (fire-and-forget) sang Webhook n8n Luồng 5 để giao diện phản hồi tức thì.
  - `GET /api/task-logs` (`task-logs/route.ts`): Truy vấn lịch sử hoạt động theo từng dự án (`project_id`).
  - Hệ thống API quản trị nền tảng: Tạo/lấy dự án (`projects/route.ts`), thêm/lấy thành viên (`members/route.ts`), gán thành viên theo vai trò vào dự án (`projects/[id]/members/route.ts`), tạo/lấy task theo dự án (`projects/[id]/tasks/route.ts`).
- **Giao diện Web (`apps/web/app/components/`):**
  - `KanbanBoard.tsx` & `TaskCard.tsx`: Bảng Kanban 4 cột kéo thả trực quan, thanh tiến độ `%` dự án, danh sách đội ngũ dự án và 4 cửa sổ Modal (`+ Tạo Dự Án`, `+ Thêm Thành Viên`, `+ Thêm Task`, `+ Gán Thành Viên vào Dự Án`).
  - `ActivityLog.tsx`: Khối nhật ký hoạt động dạng Accordion thu gọn, hiển thị người thực hiện, trạng thái cũ → mới và huy hiệu `Lead time`.

---

### 2.2. Luồng 6: Stuck Task Alert (Cảnh báo công việc bị tắc nghẽn)

#### Nhiệm vụ
- Quét tự động các task đang thực hiện (`IN_PROGRESS`, `IN_REVIEW`) nhưng bị "đóng băng" không cập nhật quá ngưỡng thời gian (`24h` Warning, `48h` Critical).
- Tự động đánh dấu điểm nghẽn vào Database, chấm điểm rủi ro và **gửi Email cảnh báo trực tiếp cho cả thành viên đang bị chậm lẫn Trưởng nhóm dự án**.

#### Những gì đã làm được
- **n8n Workflow (`n8n-workflows/member-2/flow-6-stuck-task-alert.json`):**
  - Chạy tự động mỗi 2 giờ (`Schedule - Every 2 Hours`) và hỗ trợ kích hoạt tức thì qua `Webhook - Check Stuck Tasks` (`POST /webhook/flow6-stuck-alert`).
  - Truy vấn PostgreSQL lấy danh sách task bị kẹt kèm email người thực hiện (`assignee_email`) và danh sách email Trưởng nhóm dự án (`leader_emails` từ bảng `project_members` với vai trò `Leader`, `Team Leader`, `PM`, `Manager`, `Product Owner`).
  - Phân loại mức độ (`CRITICAL` / `WARNING`), tính `risk_score` (0–100), tự động bật cờ `tasks.is_bottleneck = true`, ghi vào `task_logs`, `activity_history` (`STUCK_DETECTED`) và lưu báo cáo vào bảng `reports`.
  - Node `Code - Prepare Email Alerts` & `HTTP - Send Email Alert`: Gửi 2 mẫu email HTML riêng biệt — email nhắc nhở cá nhân cho từng thành viên bị chậm và email bảng tổng hợp điểm nghẽn cho Trưởng nhóm dự án.
- **Backend API (`apps/web/app/api/`):**
  - `GET /api/stuck-tasks` (`stuck-tasks/route.ts`): Trả về danh sách task bị kẹt theo `project_id`, tự động tính `inactive_hours`, `is_overdue` và phân cấp `CRITICAL / HIGH / MEDIUM`.
  - `POST /api/mail/send` (`mail/send/route.ts`): Dịch vụ gửi mail bằng `nodemailer` (tương thích cả Mailpit local port `1025`/`8025` để demo trực quan và SMTP Gmail thật qua `.env.local`).
- **Giao diện Web:**
  - `StuckTasksPanel.tsx`: Cảnh báo đỏ/cam nổi bật với **Slider ngang** vuốt xem từng thẻ task bị kẹt, hiển thị số giờ bị kẹt, người phụ trách, Story Points và nhãn `QUÁ HẠN` / `BOTTLENECK`.

---

### 2.3. Luồng 7: AI Bottleneck Diagnostic (AI chẩn đoán nguyên nhân điểm nghẽn)

#### Nhiệm vụ
- Đóng vai trò "Bác sĩ AI" phân tích toàn diện sức khỏe của dự án đang chọn dựa trên 4 nhóm nguyên nhân gốc rễ:
  1. `STUCK_TASKS` (Công việc tắc nghẽn lâu ngày)
  2. `OVERDUE_DEADLINE` (Công việc trễ hạn chót)
  3. `MEMBER_OVERLOAD` (Nhân sự vượt ngưỡng `max_workload`)
  4. `WORKLOAD_IMBALANCE` (Mất cân bằng khối lượng công việc giữa các thành viên)
- Phân cấp mức độ nghiêm trọng (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) và đưa ra khuyến nghị hành động cụ thể bằng tiếng Việt.

#### Những gì đã làm được
- **n8n Workflow (`n8n-workflows/member-2/flow-7-ai-bottleneck-diagnostic.json`):**
  - Hỗ trợ 3 chế độ kích hoạt: `Schedule - Every 4 Hours`, `Manual Trigger` và `Webhook - Auto Diagnostic` (`POST /webhook/flow7-diagnostic`).
  - Thu thập dữ liệu theo đúng `project_id` qua `HTTP - Collect All Data`, tính toán chỉ số định lượng tại `Code - Analyze Bottlenecks`, xây dựng ngữ cảnh chi tiết tại `Code - Build AI Prompt` và gọi **Google Gemini AI (`gemini-3.5-flash`)**.
  - Tích hợp cơ chế **Smart Fallback** tại `Code - Parse AI Response` đảm bảo luồng luôn sinh chẩn đoán chính xác ngay cả khi API AI bên ngoài quá tải, sau đó tách từng chẩn đoán và định tuyến qua `Switch - Severity Router` để lưu vào PostgreSQL.
- **Backend API (`apps/web/app/api/diagnostics/`):**
  - `GET /api/diagnostics/collect`: Gom toàn bộ dữ liệu thô (`tasks`, `stuck_tasks`, `overdue_tasks`, `members` workload, `projects`, `recent_diagnostics`), hỗ trợ lọc cô lập theo từng `project_id`.
  - `GET & POST /api/diagnostics`: Truy vấn chẩn đoán theo đúng dự án đang chọn và lưu kết quả từ n8n vào bảng `bottleneck_diagnostics`.
  - `POST /api/diagnostics/run`: Cầu nối kích hoạt ngầm Webhook Luồng 7 trên n8n trực tiếp từ giao diện Web.
- **Giao diện Web:**
  - `AIDiagnosticsPanel.tsx`: Hiển thị kết quả chẩn đoán theo đúng dự án trên **Slider ngang**, kèm danh sách khuyến nghị hành động từ AI, thẻ nhân sự/task bị ảnh hưởng.
  - **Tự động chạy ngầm** qua n8n ngay khi người dùng mở một dự án chưa có dữ liệu chẩn đoán, kèm nút **⚡ Phân tích AI ngay** và liên kết **Xem nút n8n ↗** dẫn thẳng tới màn hình `Executions` trên n8n.

---

### 2.4. Luồng 8: Member Productivity Scoring (Chấm điểm năng suất thành viên)

#### Nhiệm vụ
- Tổng hợp kết quả làm việc từ Luồng 5 và dữ liệu tắc nghẽn từ Luồng 6 để chấm điểm năng suất định lượng cho từng thành viên trên thang `0–200`.
- Đánh giá công bằng trên 4 trụ cột: **Hoàn thành – Completion (30%)**, **Đúng hạn – Timeliness (25%)**, **Tốc độ – Velocity (25%)**, và **Chất lượng – Quality (20%)**.
- Quy đổi ra hạng chữ (`A+` đến `F`), xác định xu hướng so với kỳ trước (`IMPROVING`, `STABLE`, `DECLINING`), dùng Gemini AI viết nhận xét cá nhân hóa và cập nhật ngược về hồ sơ thành viên.

#### Những gì đã làm được
- **n8n Workflow (`n8n-workflows/member-2/flow-8-member-productivity-scoring.json`):**
  - Kích hoạt định kỳ qua `Schedule - Every 6 Hours`, `Manual Trigger` hoặc chạy ngầm theo yêu cầu từ Web qua `Webhook - Auto Scoring` (`POST /webhook/flow8-productivity-scoring`).
  - Tính toán đầy đủ 4 điểm thành phần, điểm tổng `/200`, hạng chữ và xu hướng tại `Code - Calculate Scores`.
  - Gọi Gemini AI (`gemini-3.5-flash`) phân tích điểm mạnh/điểm cần cải thiện cho từng cá nhân; xử lý gộp dữ liệu an toàn kèm **Smart Fallback** tại `Code - Parse AI & Merge`.
  - Định tuyến qua `Switch - Score Trend` (`DECLINING`, `IMPROVING`, `STABLE`) để gắn metadata cảnh báo các thành viên giảm phong độ và lưu kết quả.
- **Backend API (`apps/web/app/api/productivity-scores/`):**
  - `GET /api/productivity-scores/collect`: Tổng hợp metrics từ `tasks`, `activity_history`, `project_members` và lấy `previous_score` gần nhất của từng thành viên (hỗ trợ lọc theo `project_id` và `period_days`).
  - `GET & POST /api/productivity-scores`: Trả về bảng xếp hạng mới nhất của từng thành viên (`DISTINCT ON (member_id)`) sắp xếp từ cao xuống thấp; khi lưu điểm mới đồng thời cập nhật cột `members.productivity_score`.
  - `POST /api/productivity-scores/run`: Kích hoạt ngầm Webhook Luồng 8 trên n8n từ giao diện Web.
- **Giao diện Web:**
  - `ProductivityScoresPanel.tsx`: Bảng xếp hạng thành viên dạng **Slider ngang**, hiển thị thứ hạng `#1, #2...`, điểm `/200`, huy hiệu hạng (`A+`..`F`), nhãn xu hướng (`📈 Tăng` / `➖ Ổn định` / `📉 Giảm`), 4 thanh tiến trình điểm thành phần, số liệu thực tế và hộp nhận xét của Gemini AI.
  - Tự động chạy ngầm khi dự án chưa có bảng điểm, tích hợp nút **⚡ Chấm điểm AI ngay** và nút **Xem nút n8n ↗**.

---

## 3. Hạ tầng Docker & Quy trình CI bổ trợ đã hoàn thiện

- **Kết nối Docker hai chiều (`docker-compose.yml`):** Cấu hình `extra_hosts: ["host.docker.internal:host-gateway"]` cho container `productivity_n8n` trên Linux để các luồng n8n gọi mượt mà về hệ thống API Next.js ở cổng `3000`, đồng thời Next.js gọi sang các Webhook của n8n ở cổng `5678`.
- **Kiểm thử tự động & CI Pipeline (`.github/workflows/ci.yml` & `apps/web/tests/productivity.test.mjs`):**
  - Thiết lập GitHub Actions tự động cài môi trường Node.js 22 (có cache `npm`), kiểm tra kiểu TypeScript (`tsc --noEmit`), kiểm tra đóng gói (`npm run build`) và chạy Unit Test (`npm test`) kiểm chứng công thức chấm điểm Luồng 8 cũng như cấu trúc JSON của toàn bộ 4 file workflow n8n (`member-2`).


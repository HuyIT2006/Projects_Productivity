# Luồng 8: Chấm Điểm Năng Suất Thành Viên (Member Productivity Scoring)

## 1. Nhiệm vụ của Luồng 8

**Luồng 8 (`Flow 8 - Member Productivity Scoring`)** có nhiệm vụ tự động thu thập hiệu suất làm việc thực tế của từng thành viên trong đội ngũ, chấm điểm định lượng theo 4 tiêu chí, xếp hạng, theo dõi xu hướng tăng/giảm qua các kỳ và dùng AI (Gemini) viết nhận xét cá nhân hóa.

### Vị trí trong chuỗi liên hoàn Luồng 5 – 6 – 7 – 8
- **Nhận dữ liệu từ Luồng 5:** Lấy số task đã hoàn thành (`DONE`), đúng hạn/trễ hạn, tổng Story Points, và thời gian hoàn thành trung bình (`lead_time_hours` từ `activity_history`).
- **Nhận dữ liệu từ Luồng 6:** Lấy số task đang bị kẹt quá 24 giờ (`stuck_task_count`) và số task bị gắn cờ nghẽn (`is_bottleneck = true`).
- **Phản hồi lại cho hệ thống & Luồng 7:** Lưu lịch sử đánh giá vào bảng `productivity_scores` và cập nhật điểm mới nhất vào `members.productivity_score` để Luồng 7 và các luồng điều phối khác sử dụng.

---

## 2. Công thức chấm điểm & phân loại

Mỗi thành viên được tính 4 điểm thành phần (thang `0–100`):
1. **Completion Score (30%):** Dựa trên số lượng task hoàn thành (`tasks_completed`) so với mức trung bình của nhóm (`team_averages.avg_completed`).
2. **Timeliness Score (25%):** Dựa trên tỷ lệ hoàn thành đúng hạn (`tasks_on_time` / tổng task có deadline).
3. **Velocity Score (25%):** Dựa trên tổng `story_points` hoàn thành so với trung bình nhóm, cộng thưởng nếu `avg_lead_time_hours < 48`.
4. **Quality Score (20%):** Bắt đầu từ `100`, trừ điểm khi có task bị kẹt (`-15`/task), bottleneck (`-20`/task) hoặc quá hạn (`-10`/task).

Từ 4 thành phần trên, hệ thống tính:
- **Điểm tổng (`final_score`, thang `0–200`):** `(completion * 0.30 + timeliness * 0.25 + velocity * 0.25 + quality * 0.20) * 2`
- **Xếp hạng (`score_grade`):** `A+` (≥ 180), `A` (≥ 160), `B+` (≥ 140), `B` (≥ 120), `C+` (≥ 100), `C` (≥ 80), `D` (≥ 60), `F` (< 60).
- **Xu hướng (`score_trend`):** So sánh với điểm kỳ trước trong `productivity_scores` (`IMPROVING` nếu tăng ≥ 10 điểm, `DECLINING` nếu giảm ≥ 10 điểm, còn lại là `STABLE`).

---

## 3. Những gì đã hoàn thiện cho Luồng 8

### 3.1. Hoàn thiện Workflow trên n8n (`n8n-workflows/member-2/flow-8-member-productivity-scoring.json`)
- **Thêm `Webhook - Auto Scoring` (`POST /webhook/flow8-productivity-scoring`):** Cho phép giao diện Web tự động kích hoạt chạy ngầm Luồng 8 song song với `Schedule - Every 6 Hours` và `Manual Trigger`.
- **Hỗ trợ lọc theo dự án (`project_id`):** Cập nhật node `HTTP - Collect Member Data` truyền query param `period_days` và `project_id` (nếu có).
- **Loại bỏ node `Merge - Member & Score History` & `HTTP - Check Score History` gây lỗi `chooseBranch`:** Dữ liệu `previous_score` được trả trực tiếp từ API `collect`.
- **Cập nhật node `HTTP - AI Analysis (Gemini)`:** Chuyển sang endpoint model `gemini-3.5-flash` (bật `neverError: true` và `onError: "continueRegularOutput"`).
- **Hoàn thiện code node `Code - Parse AI & Merge`:** Parse JSON nhận xét từ Gemini AI, đồng thời bổ sung **Smart Fallback** tự động tạo nhận xét tiếng Việt dựa trên số liệu thực tế nếu AI gặp sự cố hoặc quá tải.
- **Sửa node `Switch - Score Trend`:** Cấu hình `options.fallbackOutput = "extra"` để nhánh `STABLE` hoạt động bình thường khi rẽ sang `HTTP - Save Stable Score`.
- **Import & Publish lên n8n:** Đã đăng ký vào database n8n (`f8ScoringWorkflow01`) và kích hoạt webhook.

### 3.2. Xây dựng API Backend trên Next.js
1. **`GET /api/productivity-scores/collect`** (`apps/web/app/api/productivity-scores/collect/route.ts`)
   - Gom metrics từ bảng `members`, `tasks`, `project_members`, `activity_history` và `productivity_scores` (hỗ trợ lọc theo `project_id` và `period_days`).
2. **`GET /api/productivity-scores` & `POST /api/productivity-scores`** (`apps/web/app/api/productivity-scores/route.ts`)
   - `GET`: Trả về bảng điểm mới nhất của từng thành viên (sắp xếp theo `final_score` giảm dần).
   - `POST`: Lưu kết quả chấm điểm từ n8n vào bảng `productivity_scores` và đồng bộ `members.productivity_score`.
3. **`POST /api/productivity-scores/run`** (`apps/web/app/api/productivity-scores/run/route.ts`)
   - Gửi yêu cầu tới Webhook `flow8-productivity-scoring` của n8n để chạy ngầm Luồng 8 từ giao diện Web.

### 3.3. Phát triển Giao diện Web (`ProductivityScoresPanel`)
- Tạo component `apps/web/app/components/ProductivityScoresPanel.tsx` và nhúng vào `apps/web/app/components/KanbanBoard.tsx`:
  - Trình bày dạng **slider ngang + accordion thu/mở**, hiển thị thứ hạng, điểm tổng `/200`, huy hiệu hạng (`A+`–`F`), xu hướng (`IMPROVING` / `STABLE` / `DECLINING`), 4 thanh tiến trình điểm thành phần, metrics thực tế và nhận xét AI.
  - **Tự động chạy ngầm** Luồng 8 khi dự án chưa có dữ liệu bảng điểm.
  - Có nút **⚡ Chấm điểm AI ngay** để kích hoạt chấm lại bất cứ lúc nào và link **Xem nút n8n ↗** dẫn tới tab `Executions` của workflow `f8ScoringWorkflow01` trên n8n.

---

## 4. Cách chạy và kiểm tra nhanh
1. Mở giao diện web tại `http://localhost:3000`, chọn dự án và cuộn xuống mục **🏆 Bảng Điểm Năng Suất Thành Viên (Luồng 8 · Auto n8n)**.
2. Bấm **⚡ Chấm điểm AI ngay** để hệ thống chạy ngầm qua n8n và cập nhật thẻ điểm mới nhất.
3. Bấm **Xem nút n8n ↗** (hoặc mở `http://localhost:5678/workflow/f8ScoringWorkflow01/executions`) để xem lại đường đi qua từng node trên n8n.


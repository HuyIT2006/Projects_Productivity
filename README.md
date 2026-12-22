# AI Project & Productivity System

Dự án quản lý dự án và năng suất thông minh với Next.js, PostgreSQL và n8n AI Agents.

## 🛠 Tech Stack
- **Frontend & Backend:** Next.js (App Router, Tailwind CSS)
- **Database:** PostgreSQL
- **Workflow & AI Automation:** n8n + LLM (Gemini / OpenAI)

## 📁 Cấu trúc thư mục
- `apps/web/`: Mã nguồn giao diện và API Next.js.
- `database/`: Chứa file `schema.sql`, migrations và tài liệu database.
- `n8n-workflows/`: Chứa file xuất JSON của các luồng n8n.
  - `member-1/`: 4 luồng Khởi tạo & Phân bổ task.
  - `member-2/`: 4 luồng Giám sát & Phát hiện điểm nghẽn.
  - `member-3/`: 4 luồng Dự báo rủi ro & Báo cáo.

## 👥 Phân công nhiệm vụ (12 luồng)
### HoaiTrinh: Planning & Resource Allocation
1. Luồng 1: AI Task Breakdown
2. Luồng 2: Smart Workload Balancer
3. Luồng 3: Skill Matrix Matching
4. Luồng 4: Sprint Auto-scheduling

### VanHuy : Team Tracking & Bottleneck Detection
5. Luồng 5: Realtime Status Tracker
6. Luồng 6: Stuck Task Alert (Cron)
7. Luồng 7: AI Bottleneck Diagnostic
8. Luồng 8: Member Productivity Scoring (Cron)

### Thành viên 3: Forecasting, Reporting & Alerts
9.  Luồng 9: Deadline Forecasting & Risk Scoring (Cron)
10. Luồng 10: AI Weekly Executive Report (Cron)
11. Luồng 11: Daily Standup Summary (Telegram Bot)
12. Luồng 12: Burn Rate & Overtime Warning

Đóng vai trò là Senior DevOps Engineer. Tôi muốn thiết lập quy trình **CI/CD đầu tiên (Giai đoạn 1: Continuous Integration - CI)** cho dự án của tôi để tự động kiểm tra chất lượng code mỗi khi có thay đổi được đẩy lên repository, đảm bảo không đẩy code lỗi vào nhánh chính.

---

### 2. YÊU CẦU TRIỂN KHAI NHIỆM VỤ ĐẦU TIÊN (CI PIPELINE)

**Bước 1: Giải thích ngắn gọn luồng hoạt động**
* Giải thích từng bước pipeline sẽ chạy tự động như thế nào khi tôi `git push` hoặc tạo `Pull Request` vào nhánh `main` (hoặc `develop`).

**Bước 2: Tạo file cấu hình CI chuẩn mực**
* Viết nội dung file cấu hình hoàn chỉnh đúng đường dẫn chuẩn (ví dụ: `.github/workflows/ci.yml` cho GitHub Actions hoặc `.gitlab-ci.yml` cho GitLab CI).
* Pipeline đầu tiên cần thực hiện gọn nhẹ 3 việc cốt lõi:
  1. **Checkout code & Cài đặt môi trường** (kèm cấu hình cache thư viện như `composer`, `maven/gradle`, hoặc `npm` để lần chạy sau nhanh hơn).
  2. **Kiểm tra cú pháp / Build dự án** (đảm bảo code biên dịch thành công, không lỗi syntax).
  3. **Chạy Unit Test cơ bản** (nếu dự án chưa có file test nào, hãy hướng dẫn tôi tạo 1 file test mẫu đơn giản để pipeline chạy xanh 100%).

**Bước 3: Hướng dẫn kiểm thử thực tế trên máy**
* Chỉ dẫn từng bước cách tôi đẩy file này lên Git, vào mục nào trên giao diện web để xem pipeline chạy, và cách xử lý nếu pipeline báo đỏ (fail).

**Lưu ý:** Chưa cần cấu hình tự động Deploy lên server ở bước này — hãy giữ file cấu hình thật sạch, dễ đọc và có comment giải thích từng dòng lệnh để tôi nắm vững nền tảng trước khi mở rộng sang CD (Continuous Deployment).
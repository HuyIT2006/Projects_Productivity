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

### BaoHuy: Forecasting, Reporting & Alerts
9.  Luồng 9: Deadline Forecasting & Risk Scoring (Cron)
10. Luồng 10: AI Weekly Executive Report (Cron)
11. Luồng 11: Daily Standup Summary (Telegram Bot)
12. Luồng 12: Burn Rate & Overtime Warning

## 🚀 Hướng dẫn cài đặt & chạy hệ thống

### 1. Khởi chạy hạ tầng (PostgreSQL, n8n, pgAdmin)
```bash
docker-compose up -d
```
- **n8n:** `http://localhost:5678` (Import các file JSON trong `n8n-workflows/`, cấu hình credential Postgres/Gemini/Gmail và bật **Publish**).
- **pgAdmin:** `http://localhost:5050` (`admin@admin.com` / `admin`).
- **PostgreSQL:** `localhost:5432` (database `productivity_db`, tự động khởi tạo từ `database/schema.sql`).

### 2. Chạy ứng dụng Web (Next.js)
```bash
cd apps/web
cp .env.example .env.local   # Windows PowerShell: copy .env.example .env.local
npm install
npm run dev
```

### 3. Các màn hình chính
- **Bảng Kanban & Giám sát (`http://localhost:3000`):** Quản lý trạng thái task thời gian thực, phát hiện điểm nghẽn và chẩn đoán AI.
- **Lập kế hoạch & Phân bổ nguồn lực (`http://localhost:3000/planning`):**
  - Chạy riêng lẻ hoặc liên hoàn 4 tác vụ tự động: Bóc tách yêu cầu (AI) → Khớp kỹ năng → Cân bằng tải → Xếp lịch Sprint.
  - Theo dõi tải công việc từng thành viên, nhật ký `activity_history`, báo cáo `reports` và quản lý/dọn dẹp danh sách task.

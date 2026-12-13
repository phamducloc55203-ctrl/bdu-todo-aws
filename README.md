# MÃ NGUỒN ỨNG DỤNG WEB 3-TIER + S3 (PHỤC VỤ TIỂU LUẬN INF1003)
**Sinh viên:** Phạm Đức Lộc | **MSSV:** 24050030 | **Nguồn gốc mã nguồn:** Kế thừa từ kho mẫu `three-tier+s3` của học phần INF1003.

## Cấu trúc thư mục
- `backend/`: API **FastAPI + Uvicorn** (port `8000`), kết nối **MySQL/RDS** (`SQLAlchemy + PyMySQL`) và **Amazon S3** (`boto3` qua IAM Role, sinh Presigned URL). Có `Dockerfile` (`python:3.12-slim`).
- `frontend/`: Giao diện **HTML/CSS/JS** phục vụ bởi **Nginx 1.27 Alpine** (port `80`), tự động cấu hình `proxy_pass` `/api/*` tới `BACKEND_URL` thông qua `backend-url.sh`. Có `Dockerfile`.
- `db/init.sql`: Script khởi tạo bảng mẫu cho MySQL local.
- `ddos.py`: Công cụ tạo tải HTTP đa luồng để kiểm thử Auto Scaling (EC2 ASG & ECS Service Auto Scaling).

## Chạy thử nhanh ở Local bằng Docker
1. Sao chép `backend/.env.example` thành `backend/.env` và `frontend/.env.example` thành `frontend/.env`.
2. Chạy Backend + MySQL local:
   ```powershell
   cd backend
   docker compose --profile local up -d
   ```
3. Chạy Frontend:
   ```powershell
   cd ..\frontend
   docker compose up -d
   ```
4. Truy cập `http://localhost` (hoặc port cấu hình trong `frontend/docker-compose.yml`).
5. **Lưu ý bảo mật:** Không commit file `.env` chứa mật khẩu thật hoặc AWS Access Key lên GitHub/Google Classroom.

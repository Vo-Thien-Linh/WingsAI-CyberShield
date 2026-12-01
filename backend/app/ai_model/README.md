# PhoBERT Model Weights

File trọng số mô hình `model.safetensors` nặng ~540MB (vượt quá giới hạn 100MB của GitHub).

Để tải tự động cả 2 mô hình AI từ GitHub Release `models-v1`, chạy tại thư mục gốc dự án:
```bash
python scripts/download_models.py
```
Hoặc tải thủ công file `model.safetensors` từ Google Drive của nhóm và đặt vào `backend/app/ai_model/model.safetensors`.

def predict_keyword_content(text: str) -> dict:
    """Phương án dự phòng nhẹ khi dịch vụ kiểm duyệt không phản hồi."""
    lower = str(text or '').lower()
    rules = (
        (['đánh', 'đập', 'giết', 'chém', 'bạo lực', 'bắn chết', 'chết', 'đâm', 'đánh chết', 'giết chết', 'chém chết', 'chặt đầu', 'bắn'],
         'Violence', 0.95, 'hide', 'Phát hiện nội dung có yếu tố đe dọa hoặc bạo lực (Chế độ dự phòng).'),
        (['kỳ thị', 'mọi rợ', 'phản động', 'cút xéo', 'súc vật', 'bọn mọi', 'lũ mọi', 'đồ súc vật'],
         'Hate Speech', 0.92, 'hide', 'Phát hiện phát ngôn mang tính thù địch, kích động (Chế độ dự phòng).'),
        (['thần kinh', 'ngu', 'chó', 'rác', 'khốn', 'điên', 'óc chó', 'khùng', 'mất dạy', 'đồ khốn', 'đồ điên', 'thằng điên', 'thằng khùng'],
         'Toxic', 0.91, 'warn', 'Phát hiện từ ngữ xúc phạm hoặc công kích độc hại (Chế độ dự phòng).'),
    )
    for words, label, confidence, action, reason in rules:
        if any(word in lower for word in words):
            return dict(label=label, confidence=confidence, action=action, reason=reason, model_source='fallback')
    return dict(label='Normal', confidence=0.99, action='allow', reason='Nội dung an toàn, không phát hiện vi phạm.', model_source='fallback')

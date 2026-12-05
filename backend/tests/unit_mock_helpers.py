"""Shared lightweight mock builders for offline Python unit tests (no database required)."""

import types
from datetime import datetime
from unittest.mock import MagicMock


def mock_query(first_val=None, all_val=None, count_val=0, scalar_val=0):
    q = MagicMock()
    q.filter.return_value = q
    q.join.return_value = q
    q.outerjoin.return_value = q
    q.order_by.return_value = q
    q.offset.return_value = q
    q.limit.return_value = q
    q.group_by.return_value = q
    q.distinct.return_value = q
    q.first.return_value = first_val
    q.all.return_value = all_val if all_val is not None else []
    q.count.return_value = count_val
    q.scalar.return_value = scalar_val
    q.delete.return_value = 0
    return q


def mock_seq_db(*queries):
    it = iter(queries)
    db = MagicMock()
    db.query.side_effect = lambda *a, **kw: next(it, mock_query())

    def _refresh(obj):
        if getattr(obj, "id", None) is None:
            obj.id = 1
        if not isinstance(getattr(obj, "created_at", None), datetime):
            obj.created_at = datetime.utcnow()
        if getattr(obj, "is_read", None) is None:
            obj.is_read = False
        if getattr(obj, "is_recalled", None) is None:
            obj.is_recalled = False
        if getattr(obj, "status", None) is None:
            obj.status = "sent"

    db.refresh.side_effect = _refresh
    return db


def mock_user(uid="u1", name="User One"):
    return types.SimpleNamespace(
        id=uid,
        username=uid,
        email=f"{uid}@e.com",
        phone="091",
        full_name=name,
        avatar_url=None,
        cover_url=None,
        bio="bio",
        workplace=None,
        job_title=None,
        location=None,
        hometown=None,
        education=None,
        high_school=None,
        relationship_status=None,
        role="USER",
        status="active",
        is_verified=True,
        updated_at=datetime.utcnow(),
        last_seen=datetime.utcnow(),
    )

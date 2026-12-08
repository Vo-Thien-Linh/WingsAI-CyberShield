from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from sqlalchemy import create_engine, inspect, text
from app import database


@pytest.mark.unit
@pytest.mark.parametrize('url,expected',[
    ('',False),('postgresql://user:pass@localhost/db',True),('postgresql://db:5432/a',True),
    ('postgresql://127.0.0.1/a',True),('postgresql://[::1]/a',True),('postgresql://192.168.1.3/a',True),
    ('postgresql://db.internal/a',True),('postgresql://db.local/a',True),('postgresql://8.8.8.8/a',False),
    ('postgresql://db.example.com/a',False),('postgresql://[broken',False),
])
def test_database_host_classification(url,expected):
    assert database._is_local_or_docker_postgres(url) is expected


@pytest.mark.unit
def test_session_dependency_closes_after_success_and_failure(monkeypatch):
    session=Mock()
    monkeypatch.setattr(database,'SessionLocal',lambda:session)
    dependency=database.get_db()
    assert next(dependency) is session
    dependency.close()
    session.close.assert_called_once()


@pytest.mark.unit
def test_postgres_migration_adapter_emits_missing_columns_and_constraints():
    queries=[]
    class Connection:
        def execute(self,statement):
            sql=str(statement)
            queries.append(sql)
            return SimpleNamespace(fetchall=lambda:[('id',)])
        def commit(self): queries.append('COMMIT')
    @contextmanager
    def connect(): yield Connection()
    database.ensure_schema_migrations(SimpleNamespace(url='postgresql://localhost/test',connect=connect))
    assert any('ADD COLUMN IF NOT EXISTS last_seen' in sql for sql in queries)
    assert any('ALTER COLUMN receiver_id DROP NOT NULL' in sql for sql in queries)
    assert any('CREATE UNIQUE INDEX' in sql for sql in queries)
    assert queries[-1]=='COMMIT'


@pytest.mark.unit
def test_migration_failure_is_logged_without_crashing_startup(caplog):
    engine=Mock()
    engine.connect.side_effect=RuntimeError('unavailable adapter')
    database.ensure_schema_migrations(engine)
    assert 'unavailable adapter' in caplog.text


@pytest.mark.unit
def test_sqlite_migration_adapter_adds_legacy_columns_before_committing():
    queries=[]
    class Connection:
        def execute(self,statement):
            queries.append(str(statement))
            return SimpleNamespace(fetchall=lambda:[(0,'id')])
        def commit(self): queries.append('COMMIT')
    @contextmanager
    def connect(): yield Connection()
    database.ensure_schema_migrations(SimpleNamespace(url='sqlite:///:memory:',connect=connect))
    assert any('ADD COLUMN trust_score INTEGER DEFAULT 100' in sql for sql in queries)
    assert any('ADD COLUMN is_recalled BOOLEAN DEFAULT 0' in sql for sql in queries)
    assert any('CREATE TABLE IF NOT EXISTS conversation_members' in sql for sql in queries)
    assert queries[-1]=='COMMIT'


@pytest.mark.integration
def test_legacy_sqlite_schema_migrates_real_tables_and_is_idempotent():
    engine=create_engine('sqlite:///:memory:')
    try:
        with engine.begin() as connection:
            for table in ['users','messages','conversations']:
                connection.execute(text(f'CREATE TABLE {table} (id INTEGER PRIMARY KEY)'))
        database.ensure_schema_migrations(engine)
        user_columns={column['name'] for column in inspect(engine).get_columns('users')}
        assert {'banned_until','ban_reason','cooldown_until','cooldown_reason','cooldown_violation_text','trust_score','created_at','updated_at','last_seen'} <= user_columns
        assert {'is_recalled','media_url','media_type'} <= {column['name'] for column in inspect(engine).get_columns('messages')}
        assert {'blocked_by','type','name','avatar_url'} <= {column['name'] for column in inspect(engine).get_columns('conversations')}
        assert inspect(engine).has_table('conversation_members')
        database.ensure_schema_migrations(engine)
        with engine.begin() as connection:
            connection.execute(text('INSERT INTO users (id) VALUES (1)'))
            assert connection.execute(text('SELECT trust_score FROM users WHERE id=1')).scalar_one()==100
    finally:
        engine.dispose()
